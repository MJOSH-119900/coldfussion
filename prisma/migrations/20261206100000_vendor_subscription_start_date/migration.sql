ALTER TABLE "vendors" ADD COLUMN "subscription_started_at" TEXT;

UPDATE "vendors"
SET "subscription_started_at" = COALESCE("payment_authorized_at", "created_at")
WHERE "subscription_started_at" IS NULL;
