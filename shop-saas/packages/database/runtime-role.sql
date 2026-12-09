-- Provision shop_app as a separate LOGIN role with a securely supplied password first.
ALTER ROLE shop_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
GRANT USAGE ON SCHEMA public TO shop_app;
GRANT SELECT, INSERT, UPDATE ON "User" TO shop_app;
GRANT SELECT, INSERT, DELETE ON "AccountToken", "Invitation" TO shop_app;
GRANT SELECT, INSERT ON "Tenant", "TenantMember" TO shop_app;
GRANT SELECT, INSERT, UPDATE ON "Shop", "BrowserSession", "SyncTask" TO shop_app;
GRANT SELECT, INSERT, UPDATE ON "Product" TO shop_app;
GRANT SELECT ON "Order" TO shop_app;
