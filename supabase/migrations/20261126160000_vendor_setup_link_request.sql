ALTER TABLE public.vendor_requests
  ADD COLUMN IF NOT EXISTS setup_link_requested_at TEXT;
