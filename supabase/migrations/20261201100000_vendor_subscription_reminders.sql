CREATE TABLE IF NOT EXISTS public.vendor_subscription_reminders (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES public.vendors(vendor_id) ON DELETE CASCADE ON UPDATE CASCADE,
  subscription_expires_at TEXT NOT NULL,
  reminder_key TEXT NOT NULL,
  plan_key TEXT NOT NULL,
  days_before_expiry INTEGER NOT NULL,
  email_status TEXT NOT NULL DEFAULT 'not_sent',
  email_attempted_at TEXT,
  emailed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS vendor_subscription_reminders_vendor_expiry_key_key
  ON public.vendor_subscription_reminders(vendor_id, subscription_expires_at, reminder_key);
CREATE INDEX IF NOT EXISTS vendor_subscription_reminders_vendor_id_created_at_idx
  ON public.vendor_subscription_reminders(vendor_id, created_at);
