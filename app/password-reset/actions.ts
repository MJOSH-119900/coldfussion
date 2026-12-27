'use server';
import { checkPasswordAgainstBreaches } from '../../lib/password-security';
import { getSession } from '../../lib/auth';
import { createSupabaseServerClient, getAuthCallbackUrl } from '../../server/supabase';
import { getPasswordPolicyError } from '../../lib/password-policy';
import { readJson } from '../../lib/json-store';
import { createHash, randomBytes } from 'node:crypto';
import { requireAdmin, requireSuperAdmin } from '../../lib/auth';
import { createSupabaseAdminClient } from '../../server/supabase-admin';
import { prisma } from '../../server/db';
import type { User } from '@supabase/supabase-js';
import type { Prisma } from '../../generated/prisma/client';

const recoveryCollection = 'account_recovery_tokens';
type RecoveryToken = Record<string, unknown>;

function asRecoveryToken(value: unknown): RecoveryToken | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as RecoveryToken : null;
}

export async function getEmailNotificationsEnabledForRecoveryAction() {
    const siteSettings = await readJson<Record<string, unknown>>('site_settings.json', {});
    return siteSettings.email_notifications_enabled !== false;
}

export async function createManualAccountRecoveryLinkAction(emailInput: string, identityVerified: boolean) {
    const actor = await requireAdmin();
    if (identityVerified !== true) return { success: false as const, error: 'Verify the account holder through your established process before issuing a recovery link.' };
    const email = String(emailInput || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false as const, error: 'Enter the account email address.' };
    const admin = createSupabaseAdminClient();
    let user: User | undefined;
    for (let page = 1; ; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) return { success: false as const, error: 'Could not check the account. Try again later.' };
        user = data.users.find(candidate => candidate.email?.trim().toLowerCase() === email);
        if (user || data.users.length < 1000) break;
    }
    if (!user) return { success: false as const, error: 'No account was found for that email address.' };
    const role = user.app_metadata?.role;
    if (!['vendor', 'admin', 'super_admin'].includes(role)) return { success: false as const, error: 'This account type is not eligible for manual recovery.' };
    if (role === 'admin' || role === 'super_admin') {
        try { await requireSuperAdmin(); }
        catch { return { success: false as const, error: 'Only a super admin can authorize recovery for an administrator account.' }; }
    }

    let whatsappNumber = '';
    if (role === 'vendor') {
        const vendor = await prisma.vendor.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { vendorId: true, whatsappNumber: true } });
        if (!vendor || user.app_metadata?.vendor_id !== vendor.vendorId)
            return { success: false as const, error: 'The Auth account does not match a vendor record. Verify the account manually before recovery.' };
        whatsappNumber = vendor.whatsappNumber.replace(/\D/g, '');
    }

    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const now = new Date();
    await prisma.$transaction(async tx => {
        const oldTokens = await tx.storeRecord.findMany({ where: { collection: recoveryCollection } });
        const expiredIds = oldTokens.filter(row => {
            const payload = asRecoveryToken(row.data);
            const expiresAt = Date.parse(String(payload?.expiresAt || ''));
            return !Number.isFinite(expiresAt) || expiresAt <= now.getTime();
        }).map(row => row.recordId);
        if (expiredIds.length) await tx.storeRecord.deleteMany({ where: { collection: recoveryCollection, recordId: { in: expiredIds } } });
        const oldIds = oldTokens.filter(row => asRecoveryToken(row.data)?.userId === user.id).map(row => row.recordId);
        if (oldIds.length) await tx.storeRecord.deleteMany({ where: { collection: recoveryCollection, recordId: { in: oldIds } } });
        await tx.storeRecord.create({
            data: {
                collection: recoveryCollection,
                recordId: tokenHash,
                data: { userId: user.id, email, role, expiresAt: new Date(now.getTime() + 30 * 60 * 1000).toISOString(), createdBy: actor.email, identityVerifiedAt: now.toISOString() },
            },
        });
    }, { isolationLevel: 'Serializable' });

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000');
    if (!siteUrl) {
        await prisma.storeRecord.deleteMany({ where: { collection: recoveryCollection, recordId: tokenHash } });
        return { success: false as const, error: 'NEXT_PUBLIC_SITE_URL is not configured.' };
    }
    const recoveryUrl = new URL('/password-reset/recovery', siteUrl);
    recoveryUrl.hash = new URLSearchParams({ recovery_token: token }).toString();
    const whatsappUrl = whatsappNumber.length >= 10 && whatsappNumber.length <= 15
        ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Secure account recovery link for ${email} (expires in 30 minutes): ${recoveryUrl.toString()}`)}`
        : undefined;
    return { success: true as const, recoveryLink: recoveryUrl.toString(), whatsappUrl, expiresAt: new Date(now.getTime() + 30 * 60 * 1000).toISOString() };
}

export async function completeManualAccountRecoveryAction(tokenInput: string, password: string, confirmation: string) {
    const token = tokenInput.trim();
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return { success: false as const, error: 'This recovery link is invalid or expired. Ask the administrator to issue a new one.' };
    const passwordError = getPasswordPolicyError(password);
    if (passwordError) return { success: false as const, error: passwordError };
    if (password !== confirmation) return { success: false as const, error: 'Passwords do not match.' };
    const breachStatus = await checkPasswordAgainstBreaches(password);
    if (breachStatus === 'breached') return { success: false as const, error: 'This password appears in known data breaches. Choose a different password.' };
    if (breachStatus === 'unavailable') return { success: false as const, error: 'Could not check the password safely. Try again shortly; the link has not been used.' };

    const tokenHash = createHash('sha256').update(token).digest('hex');
    const record = await prisma.storeRecord.findUnique({ where: { collection_recordId: { collection: recoveryCollection, recordId: tokenHash } } });
    const payload = asRecoveryToken(record?.data);
    const expiresAt = Date.parse(String(payload?.expiresAt || ''));
    if (!payload?.userId || !payload?.role || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        await prisma.storeRecord.deleteMany({ where: { collection: recoveryCollection, recordId: tokenHash } });
        return { success: false as const, error: 'This recovery link is invalid or expired. Ask the administrator to issue a new one.' };
    }
    const claimed = await prisma.storeRecord.deleteMany({ where: { collection: recoveryCollection, recordId: tokenHash } });
    if (claimed.count !== 1) return { success: false as const, error: 'This recovery link was already used. Ask the administrator to issue a new one.' };
    try {
        const admin = createSupabaseAdminClient();
        const { data, error } = await admin.auth.admin.getUserById(String(payload.userId));
        if (error || !data.user || data.user.email?.toLowerCase() !== String(payload.email).toLowerCase() || data.user.app_metadata?.role !== payload.role)
            throw new Error('The account no longer matches this recovery link.');
        const { error: updateError } = await admin.auth.admin.updateUserById(data.user.id, { password });
        if (updateError) throw updateError;
        return { success: true as const, role: payload.role as string };
    } catch (error) {
        console.error('Manual account recovery failed:', error instanceof Error ? error.message : error);
        await prisma.storeRecord.create({ data: { collection: recoveryCollection, recordId: tokenHash, data: payload as Prisma.InputJsonObject } }).catch(restoreError => console.error('Could not restore unused recovery token:', restoreError));
        return { success: false as const, error: 'Could not update the password. The link remains available; try again or ask the administrator for a new one.' };
    }
}

export async function requestPasswordResetAction(email: string, role: 'admin' | 'vendor') {
    if (role !== 'admin' && role !== 'vendor')
        return { success: false, error: 'Invalid account type.' };
    const siteSettings = await readJson<Record<string, unknown>>('site_settings.json', {});
    if (siteSettings.email_notifications_enabled === false)
        return { success: false, error: 'Email notifications are disabled. Contact the administrator for account recovery.' };

    const normalizedEmail = email.trim().toLowerCase();
    const redirectTo = getAuthCallbackUrl(role === 'vendor' ? '/vendor/setup' : '/password-reset/complete');
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, { redirectTo });
    if (error) {
        console.error('Supabase password reset request failed:', error.message);
        return { success: false, error: 'Password recovery is temporarily unavailable. Try again later.' };
    }

    return {
        success: true,
        message: 'If an active account matches that email, password reset instructions will be sent.',
    };
}

export async function completePasswordResetAction(password: string) {
    const passwordError = getPasswordPolicyError(password);
    if (passwordError)
        return { success: false, error: passwordError };
    const breachStatus = await checkPasswordAgainstBreaches(password);
    if (breachStatus === 'breached')
        return { success: false, error: 'This password appears in known data breaches. Choose a different password.' };
    if (breachStatus === 'unavailable')
        return { success: false, error: 'Could not check the password against breach data. Try again shortly.' };

    const supabase = await createSupabaseServerClient();
    const { data: authData, error: userError } = await supabase.auth.getUser();
    if (userError || !authData.user)
        return { success: false, error: 'This password link is invalid or expired. Request a new one.' };

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
        console.error('Supabase password update failed:', error.message);
        return { success: false, error: 'Could not update the password. Request a new reset link.' };
    }

    const { error: signOutError } = await supabase.auth.signOut({ scope: 'global' });
    if (signOutError) {
        console.error('Supabase global sign-out after password reset failed:', signOutError.message);
    }

    // Updating the password completes setup. A revocation failure must not make the
    // consumed email link look like setup failed; the vendor can sign in with it now.
    return { success: true };
}

export async function changePasswordAction(currentPassword: string, newPassword: string) {
    const session = await getSession();
    if (!session)
        return { success: false, error: 'Your session has expired. Sign in again.' };
    const passwordError = getPasswordPolicyError(newPassword);
    if (passwordError)
        return { success: false, error: passwordError };
    if (newPassword === currentPassword)
        return { success: false, error: 'Choose a password different from your current password.' };

    const breachStatus = await checkPasswordAgainstBreaches(newPassword);
    if (breachStatus === 'breached')
        return { success: false, error: 'This password appears in known data breaches. Choose a different password.' };
    if (breachStatus === 'unavailable')
        return { success: false, error: 'Could not check the password against breach data. Try again shortly.' };

    const supabase = await createSupabaseServerClient();
    const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: session.email,
        password: currentPassword,
    });
    if (reauthError)
        return { success: false, error: 'Current password is incorrect.' };

    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
    if (updateError)
        return { success: false, error: 'Could not change the password. Try again later.' };

    const { error: signOutError } = await supabase.auth.signOut({ scope: 'global' });
    if (signOutError) {
        console.error('Supabase global sign-out after password change failed:', signOutError.message);
        return { success: false, error: 'Password changed, but other sessions could not be revoked. Contact the administrator.' };
    }

    return { success: true };
}
