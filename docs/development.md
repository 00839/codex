# Local development

Requirements: Node.js 20+, pnpm 9+, Docker Desktop.

1. `cp .env.example .env`
2. `docker compose up -d`
3. `pnpm install`
4. `pnpm db:generate`
5. `pnpm db:migrate`
6. `pnpm dev`

The API and UI are starter scaffolds. Registration must be configured with verified email, rate limiting, password hashing, secure cookies, CSRF protection, and transactional tenant/member creation before public production use.

Do not put real platform credentials in .env files committed to Git. Use a managed secret store in production.
