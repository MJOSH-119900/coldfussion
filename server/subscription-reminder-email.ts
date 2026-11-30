import 'server-only';

export type ReminderEmailResult = { status: 'sent' | 'not_configured' | 'failed'; emailedAt?: string };

export async function sendSubscriptionReminderEmail(input: { to: string; businessName: string; planKey: string; expiresAt: string; daysRemaining: number }): Promise<ReminderEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return { status: 'not_configured' };
  const expiry = new Date(input.expiresAt).toLocaleDateString('en', { dateStyle: 'long', timeZone: 'UTC' });
  const planName = input.planKey === 'annually' ? 'annual' : 'monthly';
  const timeRemaining = input.daysRemaining === 0 ? 'expires today' : `expires in ${input.daysRemaining} day${input.daysRemaining === 1 ? '' : 's'}`;
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
  const text = [
    `Hello ${input.businessName},`,
    '',
    `Your ${planName} vendor subscription ${timeRemaining} (${expiry}).`,
    'To keep your vendor account active, sign in to your dashboard and submit a renewal payment request before the expiry date.',
    'Your access will pause when the subscription expires if it has not been renewed.',
    '',
    `Vendor dashboard: ${siteUrl ? `${siteUrl}/vendor/dashboard` : '/vendor/dashboard'}`,
  ].join('\n');
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [input.to], subject: `Vendor subscription ${timeRemaining}`, text }),
      cache: 'no-store',
    });
    if (!response.ok) {
      console.error('Subscription reminder email delivery failed:', response.status, await response.text());
      return { status: 'failed' };
    }
    return { status: 'sent', emailedAt: new Date().toISOString() };
  } catch (error) {
    console.error('Subscription reminder email request failed:', error);
    return { status: 'failed' };
  }
}
