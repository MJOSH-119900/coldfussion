-- Storefront product discovery is intentionally exposed through the
-- get_fair_products SECURITY DEFINER RPC, which filters inactive/expired
-- vendors. Do not allow Data API roles to bypass that filtering by selecting
-- directly from the underlying products table.
REVOKE SELECT ON TABLE public.products FROM PUBLIC, anon, authenticated;

-- All application data is accessed through authenticated server actions and
-- Prisma. Close direct PostgREST access to private business/customer data.
-- Enabling RLS without client policies is intentionally deny-by-default;
-- Prisma's privileged server connection continues to work as before.
DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'store_records',
    'store_settings',
    'store_counters',
    'vendors',
    'vendor_requests',
    'vendor_product_policies',
    'vendor_product_requests',
    'vendor_upgrade_requests',
    'vendor_subscription_reminders',
    'orders',
    'order_items',
    'order_status_history',
    'analytics_events',
    'product_likes',
    'customer_inquiries',
    'product_feedback',
    'music_tracks',
    'product_discovery_history'
  ] LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    END IF;
  END LOOP;
END;
$$;

-- Preserve the intended storefront entry point and its active-subscription
-- filtering while removing direct table access.
REVOKE ALL ON FUNCTION public.get_fair_products(TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_fair_products(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO anon, authenticated;
