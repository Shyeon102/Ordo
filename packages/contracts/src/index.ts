import { z } from "zod";

export const idSchema = z.string().min(1).max(128).regex(/^\S+$/u);
export const utcInstantSchema = z.iso.datetime();
export const localDateSchema = z.iso.date();
export const localTimeSchema = z.iso.time({ precision: -1 });
export const revisionSchema = z.int().nonnegative();
export const entityTagSchema = z.string().min(3).max(260).regex(/^"[!#-~]+"$/);
export const idempotencyKeySchema = z.string().min(16).max(128).regex(/^[A-Za-z0-9._:-]+$/);
export const idempotencyHeadersSchema = z.object({
  "idempotency-key": idempotencyKeySchema,
});

const cursorSchema = z.string().min(1).max(2048);
export const paginationQuerySchema = z.strictObject({
  cursor: cursorSchema.optional(),
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/)
    .transform(Number).pipe(z.int().min(1).max(100)).optional(),
});

export function successSchema<T extends z.ZodType>(data: T) {
  return z.strictObject({ data });
}

export function paginatedSchema<T extends z.ZodType>(item: T) {
  return successSchema(z.array(item)).extend({
    meta: z.strictObject({ nextCursor: cursorSchema.nullable() }),
  });
}

export const healthResponseSchema = successSchema(z.strictObject({
  status: z.literal("ok"),
}));

export const errorStatus = {
  INVALID_JSON: 400,
  BAD_REQUEST: 400,
  AUTH_REQUIRED: 401,
  INVALID_CREDENTIALS: 401,
  TOKEN_INVALID: 401,
  FORBIDDEN: 403,
  ORIGIN_REJECTED: 403,
  NETWORK_NOT_ALLOWED: 403,
  NETWORK_AMBIGUOUS: 403,
  RESOURCE_NOT_FOUND: 404,
  CONFLICT: 409,
  USERNAME_CONFLICT: 409,
  MEMBERSHIP_CONFLICT: 409,
  EMPLOYEE_INACTIVE: 409,
  SHIFT_OVERLAP: 409,
  AVAILABILITY_CONFLICT: 409,
  OPEN_SESSION_EXISTS: 409,
  SESSION_CHANGED: 409,
  SESSION_STORE_MISMATCH: 409,
  NO_OPEN_SESSION: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  CONCURRENT_WRITE: 409,
  INVALID_STATE: 409,
  REQUEST_ALREADY_REVIEWED: 409,
  PERIOD_LOCKED: 409,
  CLOSING_BLOCKED: 409,
  REPORT_NOT_READY: 409,
  NO_DRAFT_CHANGES: 409,
  STALE_VERSION: 412,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  VALIDATION_FAILED: 422,
  INVALID_INTERVAL: 422,
  INVALID_LOCAL_TIME: 422,
  POLICY_UNRESOLVED: 422,
  AVAILABILITY_UNSET: 422,
  PRECONDITION_REQUIRED: 428,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  TEMPORARILY_UNAVAILABLE: 503,
  EXPORT_BUSY: 503,
  PUSH_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof errorStatus;
export const errorCodeSchema = z.enum(Object.keys(errorStatus) as ErrorCode[]);

export const requestSourceSchema = z.enum(["param", "query", "json", "header"]);
export const requestIdSchema = z.uuidv4();
export const validationIssueSchema = z.strictObject({
  field: requestSourceSchema,
  code: z.string(),
});
export const errorResponseSchema = z.strictObject({
  error: z.strictObject({
    code: errorCodeSchema,
    requestId: requestIdSchema,
    messageKey: z.string().min(1),
    details: z.array(validationIssueSchema).optional(),
  }),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type RequestSource = z.infer<typeof requestSourceSchema>;
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

// Project only fields safe for generic client handling. Domain details require
// their own schema and should never be displayed as arbitrary server text.
const clientErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    requestId: requestIdSchema,
    messageKey: z.string(),
  }),
});

export function parseApiError(status: number, body: unknown) {
  const parsed = clientErrorSchema.safeParse(body);
  if (!parsed.success) return null;
  const { error } = parsed.data;
  if (errorStatus[error.code] !== status || error.messageKey !== `errors.${error.code}`) return null;
  return error;
}
