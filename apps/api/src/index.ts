import { healthResponseSchema } from "@ordo/contracts";
import { Hono } from "hono";
import { ApiError, errorResponse, type ApiEnv } from "./errors.js";
import { guardRequest } from "./request-guards.js";

export function createApi() {
  const app = new Hono<ApiEnv>();

  app.use("*", async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("X-Request-Id", requestId);
    c.header("Cache-Control", "no-store");
    await next();
  });

  app.use("/api/*", guardRequest);

  app.onError((error, c) => {
    if (error instanceof ApiError) return errorResponse(c, error);

    console.error({ code: "INTERNAL_ERROR", requestId: c.var.requestId });
    return errorResponse(c, new ApiError("INTERNAL_ERROR"));
  });

  app.notFound((c) => errorResponse(c, new ApiError("RESOURCE_NOT_FOUND")));

  return app.get("/api/v1/health", (c) => c.json(healthResponseSchema.parse({
    data: { status: "ok" },
  })));
}

export default createApi();
