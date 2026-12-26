ALTER TABLE "vendor_requests"
  ADD COLUMN IF NOT EXISTS "bank_account_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "social_media_url" TEXT NOT NULL DEFAULT '';
