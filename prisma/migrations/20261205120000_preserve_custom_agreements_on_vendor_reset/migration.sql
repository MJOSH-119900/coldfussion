ALTER TABLE "vendor_custom_agreements"
  ADD COLUMN "vendor_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "vendor_username" TEXT NOT NULL DEFAULT '';

UPDATE "vendor_custom_agreements" AS agreement
SET "vendor_name" = vendor."business_name",
    "vendor_username" = vendor."username"
FROM "vendors" AS vendor
WHERE agreement."vendor_id" = vendor."vendor_id";

ALTER TABLE "vendor_custom_agreements"
  DROP CONSTRAINT "vendor_custom_agreements_vendor_id_fkey";
