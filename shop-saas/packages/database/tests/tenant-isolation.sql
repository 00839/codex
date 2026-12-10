\set ON_ERROR_STOP on
BEGIN;

INSERT INTO "User" (id, email, "passwordHash") VALUES
  ('rls-user-a', 'rls-a@example.invalid', ''), ('rls-user-b', 'rls-b@example.invalid', '');
INSERT INTO "Tenant" (id, slug, name) VALUES
  ('rls-a', 'rls-a', 'A'), ('rls-b', 'rls-b', 'B');
INSERT INTO "TenantMember" (id, "tenantId", "userId", role) VALUES
  ('rls-member-a', 'rls-a', 'rls-user-a', 'OWNER'), ('rls-member-b', 'rls-b', 'rls-user-b', 'OWNER');
INSERT INTO "Shop" (id, "tenantId", name, "updatedAt") VALUES
  ('rls-shop-a', 'rls-a', 'A', now()), ('rls-shop-b', 'rls-b', 'B', now());

SET LOCAL ROLE shop_app;

DO $$
BEGIN
  IF EXISTS (SELECT FROM "Shop") OR EXISTS (SELECT FROM "Tenant") THEN
    RAISE EXCEPTION 'Unscoped runtime can see tenants or shops';
  END IF;
END $$;

SELECT set_config('app.user_id', 'rls-user-a', true);

DO $$
BEGIN
  IF (SELECT array_agg(id) FROM "Tenant") IS DISTINCT FROM ARRAY['rls-a'] OR
     (SELECT array_agg(id) FROM "TenantMember") IS DISTINCT FROM ARRAY['rls-member-a'] THEN
    RAISE EXCEPTION 'Account discovery leaked another tenant';
  END IF;
END $$;

SELECT set_config('app.tenant_id', 'rls-a', true);

DO $$
DECLARE affected integer;
BEGIN
  IF (SELECT array_agg(id) FROM "Shop") IS DISTINCT FROM ARRAY['rls-shop-a'] THEN
    RAISE EXCEPTION 'Shop list is not isolated';
  END IF;

  UPDATE "Shop" SET name = 'wrong' WHERE id = 'rls-shop-b';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'Cross-tenant update succeeded'; END IF;

  BEGIN
    INSERT INTO "Shop" (id, "tenantId", name, "updatedAt") VALUES ('rls-cross', 'rls-b', 'Cross', now());
    RAISE EXCEPTION 'Cross-tenant insert succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO "BrowserSession" (id, "tenantId", "shopId") VALUES ('rls-cross', 'rls-a', 'rls-shop-b');
    RAISE EXCEPTION 'Cross-tenant shop/session relationship succeeded';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO "SyncTask" (id, "tenantId", "shopId", source, "entityType", "updatedAt")
      VALUES ('rls-cross', 'rls-a', 'rls-shop-b', 'BROWSER', 'PRODUCT', now());
    RAISE EXCEPTION 'Cross-tenant shop/task relationship succeeded';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  INSERT INTO "BrowserSession" (id, "tenantId", "shopId") VALUES ('rls-own', 'rls-a', 'rls-shop-a');
END $$;
ROLLBACK;

SET ROLE shop_app;
DO $$
BEGIN
  IF EXISTS (SELECT FROM "Shop") OR EXISTS (SELECT FROM "TenantMember") THEN
    RAISE EXCEPTION 'Tenant scope escaped transaction';
  END IF;
END $$;
RESET ROLE;
