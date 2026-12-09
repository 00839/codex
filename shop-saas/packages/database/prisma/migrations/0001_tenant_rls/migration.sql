-- Defense-in-depth tenant isolation. API must set app.tenant_id inside each transaction.
-- Runtime DB role must NOT be a superuser and must not have BYPASSRLS.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['TenantMember','Shop','BrowserSession','SyncTask','Product','Order']
  LOOP
    EXECUTE format('ALTER TABLE "%I" ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE "%I" FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON "%I" USING ("tenantId" = current_setting(''app.tenant_id'', true)) WITH CHECK ("tenantId" = current_setting(''app.tenant_id'', true))', t);
  END LOOP;
END $$;
