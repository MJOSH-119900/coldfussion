ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS max_product_images INTEGER,
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT;
