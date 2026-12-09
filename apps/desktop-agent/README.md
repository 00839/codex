# Desktop Agent (Windows)

Reserved for the signed Windows desktop execution client. Initial release contract:
- Device enrollment via one-time pairing code.
- Short-lived scoped device tokens; rotate and revoke server-side.
- Heartbeats and task leases with idempotency keys.
- No upload of Douyin passwords, browser cookies, or OAuth secrets.
- Only execute data access tasks supported by the tenant's approved official scopes.

Desktop packaging and enrollment API are not implemented yet.
