'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createBrowserClient } from '@supabase/ssr';

type EmailOtpType = 'invite' | 'recovery';

function safeNextPath(redirectTo: string, type: EmailOtpType) {
    const fallback = type === 'recovery' ? '/password-reset/complete' : '/vendor/setup';
    if (!redirectTo) return fallback;
    try {
        const redirect = new URL(redirectTo, window.location.origin);
        if (redirect.origin !== window.location.origin) return fallback;
        const next = redirect.pathname === '/auth/callback'
            ? redirect.searchParams.get('next') || fallback
            : redirect.pathname;
        return next.startsWith('/') && !next.startsWith('//') ? next : fallback;
    } catch {
        return fallback;
    }
}

export default function AuthEmailConfirmPage({ tokenHash, type, redirectTo }: { tokenHash: string; type: string; redirectTo: string }) {
    const router = useRouter();
    const [linkTokenHash, setLinkTokenHash] = useState(tokenHash);
    const [linkType, setLinkType] = useState(type);
    const [linkRedirectTo, setLinkRedirectTo] = useState(redirectTo);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const validType = linkType === 'invite' || linkType === 'recovery';

    useEffect(() => {
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        queueMicrotask(() => {
            setLinkTokenHash(current => current || fragment.get('token_hash') || '');
            setLinkType(current => current || fragment.get('type') || '');
            setLinkRedirectTo(current => current || fragment.get('redirect_to') || '');
        });
    }, []);

    async function continueToSetup() {
        if (!linkTokenHash || !validType || submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
            const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
            if (!supabaseUrl || !supabaseKey) throw new Error('Account setup is temporarily unavailable.');
            const supabase = createBrowserClient(supabaseUrl, supabaseKey, {
                auth: { detectSessionInUrl: false },
            });
            const { error: verifyError } = await supabase.auth.verifyOtp({
                token_hash: linkTokenHash,
                type: linkType as EmailOtpType,
            });
            if (verifyError) {
                console.error('Supabase email link verification failed:', verifyError.message);
                setError('This email link was already used or has expired. Ask the administrator to send a fresh link.');
                return;
            }
            router.replace(safeNextPath(linkRedirectTo, linkType as EmailOtpType));
            router.refresh();
        } catch (confirmError) {
            console.error('Could not verify Supabase email link:', confirmError instanceof Error ? confirmError.message : confirmError);
            setError('Could not verify this email link right now. Please try again.');
        } finally {
            setSubmitting(false);
        }
    }

    return <main className="grid min-h-screen place-items-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl bg-white p-7 text-center shadow-2xl sm:p-9">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-700">Fussion secure account setup</p>
        <h1 className="mt-3 text-3xl font-black text-slate-950">Continue to your account</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Click below to verify your email and continue setting up your password. This extra step keeps email security scanners from using your link before you do.</p>
        {error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left text-sm font-semibold text-rose-800"><p>{error}</p><Link href="/vendor/setup?authError=invalid-link" className="mt-2 inline-block underline">Request a fresh setup email</Link></div>}
        <button type="button" onClick={() => void continueToSetup()} disabled={!linkTokenHash || !validType || submitting} className="mt-6 w-full rounded-xl bg-emerald-700 px-5 py-3.5 font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? 'Verifying...' : 'Verify email and continue'}
        </button>
        {(!linkTokenHash || !validType) && <p className="mt-4 text-sm text-slate-600">This email link is incomplete. <Link href="/vendor/setup?authError=invalid-link" className="underline">Request a fresh setup email</Link> or ask the administrator to resend it.</p>}
      </section>
    </main>;
}
