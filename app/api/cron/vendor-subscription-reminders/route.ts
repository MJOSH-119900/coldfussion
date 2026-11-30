import { randomUUID, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { readJson } from '../../../../lib/json-store';
import { prisma } from '../../../../server/db';
import { sendSubscriptionReminderEmail } from '../../../../server/subscription-reminder-email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function hasValidCronSecret(request: Request, expectedSecret: string) {
  const authorization = request.headers.get('authorization') || '';
  const suppliedSecret = authorization.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : '';
  const supplied = Buffer.from(suppliedSecret);
  const expected = Buffer.from(expectedSecret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function dayStamp(date: Date) {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: 'Cron endpoint is not configured.' }, { status: 503 });
  if (!hasValidCronSecret(request, secret)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  try {
    const today = dayStamp(new Date());
    const settings = await readJson<Record<string, unknown>>('site_settings.json', {});
    const emailEnabled = settings.email_notifications_enabled !== false;
    const vendors = await prisma.vendor.findMany({
      where: { subscriptionStatus: 'active', status: { in: ['approved', 'active'] }, subscriptionPlan: { in: ['monthly', 'annually'] }, subscriptionExpiresAt: { not: null } },
      select: { vendorId: true, businessName: true, email: true, subscriptionPlan: true, subscriptionExpiresAt: true },
    });
    let remindersProcessed = 0;
    let emailsSent = 0;
    let emailsFailed = 0;

    for (const vendor of vendors) {
      const expiryValue = vendor.subscriptionExpiresAt;
      if (!expiryValue || !vendor.subscriptionPlan) continue;
      const expiryDate = new Date(expiryValue);
      if (!Number.isFinite(expiryDate.getTime())) continue;
      const daysRemaining = Math.floor((dayStamp(expiryDate) - today) / 86400000);
      if (daysRemaining < 0) continue;
      const offsets = vendor.subscriptionPlan === 'annually' ? [30, 7, 2, 0] : [7, 3, 1, 0];
      const stage = offsets.filter(offset => offset >= daysRemaining).sort((a, b) => a - b)[0];
      if (stage === undefined) continue;
      const reminderKey = `${vendor.subscriptionPlan}_${stage}`;
      const unique = { vendorId: vendor.vendorId, subscriptionExpiresAt: expiryValue, reminderKey };
      const reminder = await prisma.vendorSubscriptionReminder.upsert({
        where: { vendorId_subscriptionExpiresAt_reminderKey: unique },
        create: {
        id: randomUUID(), ...unique, planKey: vendor.subscriptionPlan, daysBeforeExpiry: stage,
        emailStatus: emailEnabled ? 'not_sent' : 'disabled', createdAt: new Date().toISOString(),
        },
        update: {},
      });
      remindersProcessed += 1;
      if (!emailEnabled) {
        if (!reminder.emailedAt && reminder.emailStatus !== 'disabled') await prisma.vendorSubscriptionReminder.update({ where: { id: reminder.id }, data: { emailStatus: 'disabled' } });
        continue;
      }
      if (reminder.emailedAt) continue;

      const attemptTime = new Date();
      const staleAttemptBefore = new Date(attemptTime.getTime() - 10 * 60 * 1000).toISOString();
      const claim = await prisma.vendorSubscriptionReminder.updateMany({
        where: { id: reminder.id, emailedAt: null, OR: [
          { emailStatus: { not: 'sending' } },
          { emailAttemptedAt: null },
          { emailAttemptedAt: { lt: staleAttemptBefore } },
        ] },
        data: { emailStatus: 'sending', emailAttemptedAt: attemptTime.toISOString() },
      });
      if (claim.count !== 1) continue;

      const delivery = await sendSubscriptionReminderEmail({
        to: vendor.email, businessName: vendor.businessName, planKey: vendor.subscriptionPlan,
        expiresAt: expiryValue, daysRemaining,
      });
      await prisma.vendorSubscriptionReminder.update({ where: { id: reminder.id }, data: {
        emailStatus: delivery.status,
        emailedAt: delivery.emailedAt || null,
      } });
      if (delivery.status === 'sent') emailsSent += 1;
      if (delivery.status === 'failed') emailsFailed += 1;
    }

    return NextResponse.json({ ok: true, remindersProcessed, emailsSent, emailsFailed, emailNotificationsEnabled: emailEnabled });
  } catch (error) {
    console.error('Vendor subscription reminder job failed:', error);
    return NextResponse.json({ error: 'Could not process subscription reminders.' }, { status: 503 });
  }
}
