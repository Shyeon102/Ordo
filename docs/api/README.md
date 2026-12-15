# Ordo API Contract v0.4 — draft

- `conventions.md`: HTTP, DTO, authorization, range semantics, concurrency, idempotency
- `endpoints.md`: full proposed route catalog with requirement IDs and access checks
- `openapi.json`: OpenAPI 3.1 structural request/response DTOs, path/query/header parameters
- `workflows.md`: cross-field rules, atomic workflows, operational open decisions
- `errors.md`: stable machine codes and client handling
- `implementation-handoff.md`: Orca implementation plan and acceptance cases
- `validate_contract.py`: local structural checks (not HTTP runtime tests)
- `validation.txt`: actual local validation output

OpenAPI is a wire design candidate; it includes a deliberately unresolved auth cookie placeholder because actual auth-poc source was not available. Better Auth native routes must be mapped before generation. The API-00 workspace contains common DTOs and health only. See api-00.md. Some user-visible flows require UX review and contract refinements (e.g. multi-shift atomic swaps). Field validation and authorization still required. No DB migration changes in v0.4.
