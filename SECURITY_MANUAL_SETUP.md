# Manual Supabase and Vercel security setup

This checklist covers account-level changes that cannot be confirmed from a Git checkout. The repository documents that a Supabase secret API key was exposed in diagnostic output. **Assume that key is compromised until Supabase confirms it has been revoked.** The repository does not provide evidence that rotation has already happened.

## 1. Rotate the exposed Supabase key

1. In the Supabase Dashboard, open **Project Settings → API Keys**. Create a replacement **Secret API key** (`sb_secret_…`). Keep the value private; do not paste it into Git, chat, tickets, or a shell command.
2. In Vercel, open the production project's **Settings → Environment Variables**. Set `SUPABASE_SECRET_KEY` to the replacement and scope it to Production. Mark it sensitive/encrypted. Do not use a `NEXT_PUBLIC_` name. This app's server admin client reads only `SUPABASE_SECRET_KEY`.
3. Remove any old `SUPABASE_SERVICE_ROLE_KEY` or compromised `SUPABASE_SECRET_KEY` values from Vercel and local environment files. `.env.local` is ignored by Git.
4. Redeploy production so the server receives the replacement. Verify a server-side operation that uses the key, such as admin vendor approval or a Storage upload. Optionally run `npm run supabase:verify-secret` locally; it prints only whether Supabase Auth Admin access succeeded.
5. Return to Supabase and delete/revoke the exposed **Secret API key**. If the exposed credential was the legacy `service_role` key, follow Supabase's legacy-key rotation flow and check all dependent services before disabling the legacy keys. Do not rotate a JWT signing secret as a substitute for rotating an API key.
6. Confirm the exposed key is no longer active in Supabase. A successful request using the replacement does **not** prove the old key was revoked.

## 2. Apply the Data API lockdown migration

The migration `20261201110000_lock_down_public_data_api` removes direct Data API reads from `products` while preserving the storefront's `get_fair_products` RPC, which filters inactive and expired vendors. It enables deny-by-default RLS and revokes `anon`/`authenticated`/`PUBLIC` table privileges for application tables containing vendor, order, customer, and store data. Server-side Prisma access is unchanged.

Apply it through the Supabase SQL Editor using `supabase/migrations/20261201110000_lock_down_public_data_api.sql`, or through Prisma using `npx prisma migrate deploy` (with the intended production database URLs loaded in the environment). Vercel deployment alone does not run this database migration. Confirm it completed successfully before treating the production Data API as secured.

Then run this read-only SQL in the Supabase SQL Editor. It should return no `anon` or `authenticated` `SELECT` grants for `products`; private tables should have RLS enabled and no table grants to those roles. `get_fair_products` should remain executable by `anon` and `authenticated`.

```sql
SELECT c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       g.grantee,
       g.privilege_type
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
LEFT JOIN information_schema.role_table_grants AS g
  ON g.table_schema = n.nspname AND g.table_name = c.relname
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'products', 'vendors', 'vendor_requests', 'orders', 'order_items',
    'order_status_history', 'customer_inquiries', 'vendor_upgrade_requests',
    'vendor_product_policies', 'vendor_product_requests',
    'vendor_subscription_reminders'
  )
  AND (g.grantee IN ('anon', 'authenticated') OR c.relname = 'products')
ORDER BY c.relname, g.grantee, g.privilege_type;

SELECT grantee, privilege_type
FROM information_schema.routine_privileges
WHERE specific_schema = 'public'
  AND routine_name = 'get_fair_products'
ORDER BY grantee, privilege_type;
```

Do not add direct public table grants to make storefront browsing work. The storefront should continue to use the filtered RPC.

## 3. Launch verification record

Record the date and operator who confirmed (a) the replacement key works in Vercel, (b) the old key is revoked in Supabase, and (c) the lockdown migration and SQL checks completed against the production project. These items require access to the Supabase/Vercel accounts; they cannot be attested to by this repository alone.
