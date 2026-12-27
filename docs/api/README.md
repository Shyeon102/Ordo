# Ordo API Contract v0.4 — draft

- `conventions.md`: HTTP, DTO, authorization, range semantics, concurrency, idempotency
- `endpoints.md`: full proposed route catalog with requirement IDs and access checks
- `openapi.json`: OpenAPI 3.1 structural request/response DTOs, path/query/header parameters
- `workflows.md`: cross-field rules, atomic workflows, operational open decisions
- `errors.md`: stable machine codes and client handling
- `implementation-handoff.md`: Orca implementation plan and acceptance cases
- `validate_contract.py`: local structural checks (not HTTP runtime tests)
- `validation.txt`: actual local validation output

Run `pnpm test` at the workspace root to build the shared contracts, verify OpenAPI parity and run HTTP tests. After reviewing schema changes, run `pnpm --filter @ordo/contracts generate` and commit the regenerated `packages/contracts/src/dto.ts`. The generator reads local JSON only. Run `python3 docs/api/validate_contract.py` with jsonschema for the independent structural checks.

The contract contains one implemented health operation and 110 proposed application operations. Generated Zod DTOs are available from `@ordo/contracts/dto`. They validate wire structure only. Native Better Auth cookie and route mapping still require integration tests with DB-01 before client generation. See api-00.md for scope and limits.
