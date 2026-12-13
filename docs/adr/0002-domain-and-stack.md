# ADR 0002 — v0.2 domain and stack direction

Status: accepted product decisions; conditional infrastructure. Date: 2026-12-13.

Use one organization with multiple stores, no legal entity object; optional store legal name only. Employee contracts are employee-level, not store allocations. Employees can work across stores; admin has identical effective permissions across assigned stores with Super Admin overrides. Availability supports multiple windows/day. Schedule time-only, employee color, template color; no position, explicit sort_order or overnight flag. Preserve raw punches and allow confirmed new IN after previous missing OUT. Managers configure store meal policy. Manager submits closing, office approves or returns without editing. In-app notification always and global Push toggle only.

Adopt React PWA and Hono TypeScript modular monolith; D1/Drizzle/Better Auth/Workers conditional on PoCs. Field visit is a production gate, not a blanket development gate. See open decisions for unresolved operational details. Physical schema and API still draft/not implemented.
