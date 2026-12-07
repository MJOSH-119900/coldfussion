CREATE TABLE "vendor_custom_agreements" (
  "id" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "vendor_id" TEXT NOT NULL,
  "buyer_name" TEXT NOT NULL,
  "buyer_contact" TEXT NOT NULL DEFAULT '',
  "order_reference" TEXT NOT NULL DEFAULT '',
  "document_path" TEXT NOT NULL,
  "created_at" TEXT NOT NULL,
  CONSTRAINT "vendor_custom_agreements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vendor_custom_agreements_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("vendor_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "vendor_custom_agreements_vendor_id_created_at_idx" ON "vendor_custom_agreements"("vendor_id", "created_at");
