# Error codes — initial application catalog

Stable machine codes; `messageKey` maps to ko/fr/en. Do not forward SQL/library internals. Auth adapter may retain native wire shape until facade translation is implemented; do not claim parity before tests.

| HTTP | Code | Client behavior |
|---|---|---|
| 400 | INVALID_JSON | Fix malformed JSON. |
| 413 | PAYLOAD_TOO_LARGE | Reduce the request body to at most 1 MiB. |
| 415 | UNSUPPORTED_MEDIA_TYPE | Send JSON. |
| 500 | INTERNAL_ERROR | Record the request ID. Reconcile uncertain writes before retry. |
| 409 | CONFLICT | Generic application conflict. Prefer domain codes in business routes. |
| 400 | BAD_REQUEST | Correct malformed input; do not retry unchanged. |
| 401 | AUTH_REQUIRED / INVALID_CREDENTIALS / TOKEN_INVALID | Login or request a new link; no account enumeration. |
| 403 | FORBIDDEN / ORIGIN_REJECTED | Do not retry without authorization. |
| 403 | NETWORK_NOT_ALLOWED / NETWORK_AMBIGUOUS | Check store Wi-Fi; if unresolved offer correction. |
| 404 | RESOURCE_NOT_FOUND | Missing or outside scope; no distinction. |
| 409 | USERNAME_CONFLICT | After validating the invitation, ask the invitee to choose another username. Roll back redemption on collision. |
| 409 | MEMBERSHIP_CONFLICT / EMPLOYEE_INACTIVE | Review eligibility and existing schedule/session. |
| 409 | SHIFT_OVERLAP / AVAILABILITY_CONFLICT | Edit assignment or authorized availability; generic hidden-store conflicts. |
| 409 | OPEN_SESSION_EXISTS | Own prior session ID/revision; deliberate missing-OUT confirmation. |
| 409 | SESSION_CHANGED / SESSION_STORE_MISMATCH / NO_OPEN_SESSION | Refresh state; correction if necessary. |
| 409 | IDEMPOTENCY_KEY_REUSED | Never reuse key for changed intent. |
| 409 | CONCURRENT_WRITE | Refresh and retry only safe intent; no partial mutation. |
| 409 | INVALID_STATE / REQUEST_ALREADY_REVIEWED | Reload current state. |
| 409 | PERIOD_LOCKED | Reopen/return through authorized closing flow. |
| 409 | CLOSING_BLOCKED / REPORT_NOT_READY | Review missing/pending items and approved sources. |
| 409 | NO_DRAFT_CHANGES | No new publication created. |
| 412 | STALE_VERSION | Refetch ETag; user reviews changed state. |
| 422 | VALIDATION_FAILED / INVALID_INTERVAL / INVALID_LOCAL_TIME | Correct fields and times. |
| 422 | POLICY_UNRESOLVED / AVAILABILITY_UNSET | Explicit pending policy, never silently substitute a default. |
| 428 | PRECONDITION_REQUIRED | Fetch current resource or required version. |
| 429 | RATE_LIMITED | Respect Retry-After; do not spam login or attendance. |
| 503 | TEMPORARILY_UNAVAILABLE / EXPORT_BUSY / PUSH_UNAVAILABLE | Bounded retry and visible failure; no fake success. |

For request timeouts there may be no HTTP response. Preserve original attendance idempotency key, fetch status and let user resolve uncertainty; never auto-retry as a new punch. Only authorized own-session details may be included in OPEN_SESSION_EXISTS. Error details for other-store conflicts, validation of hidden resources and auth failures must not reveal sensitive information.
