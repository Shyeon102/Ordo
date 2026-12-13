# Technical stack v0.2

## Adopted direction
TypeScript; React/Vite responsive PWA; React Router, Tailwind CSS, shadcn/ui, TanStack Query, i18next (ko/fr/en), Zod; Zustand only if needed. Hono REST API, same-origin HTTPS, DB-backed HttpOnly Secure cookies, Ordo authorization; modular monolith; pnpm workspaces, Vitest, Playwright, GitHub Actions. Mac Studio is development only; cloud production. Orca for parallel work, Hermes for isolated PoCs.

## PoC adoption update (v0.3)
Cloudflare Workers/D1, Drizzle, Better Auth adopted for development; production conditional. Native D1 prepared batches permitted. XlsxFlow 1.2.1 selected for pilot instead of ExcelJS; license/maintenance and Microsoft Excel compatibility pending. Cron Triggers and Web Push/VAPID remain conditional. Workers Paid recommended for production; not authorized or purchased. Free-first, never weaken security to fit budget. Verify cloud CPU, database atomicity and recovery, push on actual devices, Excel resource limits. No native app. Public IP verification is network evidence, not proof of physical presence. Validate every attendance mutation server-side.

## Repository proposal
`apps/web`, `apps/api`, `packages/database`, `packages/domain`, `packages/contracts`, `packages/i18n`, `tests`, `docs`. Pure domain functions should not depend on HTTP or D1. Shared API schemas and DB migrations require coordination. Production credentials and employee data never enter agent prompts.
