ALTER TABLE "vendor_requests"
  ADD COLUMN "verification_replacement_status" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN "verification_replacement_reason" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "verification_replacement_path" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "verification_replacement_doc_type" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "verification_replacement_requested_at" TEXT,
  ADD COLUMN "verification_replacement_requested_by" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "verification_replacement_submitted_at" TEXT,
  ADD COLUMN "verification_replacement_reviewed_at" TEXT,
  ADD COLUMN "verification_replacement_admin_note" TEXT NOT NULL DEFAULT '';

CREATE INDEX "vendor_requests_verification_replacement_status_idx"
  ON "vendor_requests"("verification_replacement_status");
