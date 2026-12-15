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

const cursorSchema = z.string().min(1).max(1024);
export const paginationQuerySchema = z.strictObject({
  cursor: cursorSchema.optional(),
  limit: z.string().regex(/^[1-9][0-9]{0,2}$/)
    .transform(Number).pipe(z.int().max(100)).optional(),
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
  BAD_REQUEST: 400,
  INVALID_JSON: 400,
  VALIDATION_FAILED: 422,
  AUTH_REQUIRED: 401,
  FORBIDDEN: 403,
  ORIGIN_REJECTED: 403,
  PAYLOAD_TOO_LARGE: 413,
  RESOURCE_NOT_FOUND: 404,
  CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  CONCURRENT_WRITE: 409,
  STALE_VERSION: 412,
  PRECONDITION_REQUIRED: 428,
  UNSUPPORTED_MEDIA_TYPE: 415,
  INTERNAL_ERROR: 500,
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
