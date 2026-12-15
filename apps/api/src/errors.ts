import { errorStatus, type ErrorCode, type ErrorResponse, type ValidationIssue } from "@ordo/contracts";
import type { Context } from "hono";

export type ApiEnv = {
  Variables: { requestId: string };
};

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly issues?: readonly ValidationIssue[],
  ) {
    super(code);
  }
}

export function errorResponse(c: Context<ApiEnv>, error: ApiError) {
  const body: ErrorResponse = {
    error: {
      code: error.code,
      messageKey: `errors.${error.code}`,
      requestId: c.var.requestId,
      details: error.issues?.slice(),
    },
  };
  return c.json(body, errorStatus[error.code]);
}
