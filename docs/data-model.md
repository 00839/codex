# Data model notes

- Tenant-owned entities are linked to Tenant and indexed by tenantId.
- Membership is the authorization boundary between a user and a tenant.
- Device credentials are stored as hashes; the raw pairing secret is shown once.
- Creator identity should prefer the platform's stable authorized user identifier. Profile URLs and nicknames are not reliable unique keys.
- MessageConsent stores evidence references and revocation timestamps. Unknown consent is never treated as granted.
- MessageRecord starts in DRAFT. The production transition to APPROVED/SENT must verify official API capability, recipient-level permission, opt-out status, approval identity and an auditable provider response.
- For production, add PostgreSQL RLS policies and set app.tenant_id in each transaction after membership authorization.
