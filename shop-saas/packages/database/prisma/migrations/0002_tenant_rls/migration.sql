BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['TenantMember','Shop','BrowserSession','SyncTask','Product','Order','Invitation']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING ("tenantId" = NULLIF(current_setting(''app.tenant_id'', true), '''')) WITH CHECK ("tenantId" = NULLIF(current_setting(''app.tenant_id'', true), ''''))',
      t
    );
  END LOOP;
END $$;

CREATE POLICY own_unscoped_memberships ON "TenantMember" FOR SELECT
  USING (NULLIF(current_setting('app.tenant_id', true), '') IS NULL
    AND "userId" = NULLIF(current_setting('app.user_id', true), ''));

ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "Tenant"
  USING (id = NULLIF(current_setting('app.tenant_id', true), ''))
  WITH CHECK (id = NULLIF(current_setting('app.tenant_id', true), ''));

CREATE POLICY member_tenants ON "Tenant" FOR SELECT USING (
  NULLIF(current_setting('app.tenant_id', true), '') IS NULL AND EXISTS (
    SELECT 1 FROM "TenantMember" m
    WHERE m."tenantId" = "Tenant".id AND m."userId" = NULLIF(current_setting('app.user_id', true), '')
  )
);

COMMIT;
