ALTER TABLE "vendors" ADD COLUMN "listing_mode" TEXT NOT NULL DEFAULT 'both';
ALTER TABLE "vendor_requests" ADD COLUMN "listing_mode" TEXT NOT NULL DEFAULT 'standard';
