import type { RequestSource } from "@ordo/contracts";
import type { HonoRequest } from "hono";
import { createMiddleware } from "hono/factory";
import type { z } from "zod";
import { ApiError, type ApiEnv } from "./errors.js";

async function readInput(request: HonoRequest, source: RequestSource): Promise<unknown> {
  switch (source) {
    case "param":
      return request.param();
    case "query":
      return Object.fromEntries(Object.entries(request.queries()).map(
        ([key, values]) => [key, values?.length === 1 ? values[0] : values],
      ));
    case "header":
      return request.header();
    case "json": {
      const mediaType = request.header("content-type")?.split(";", 1)[0].trim();
      if (!mediaType || !/^application\/(?:json|[\w!#$%&'*+.^`|~-]+\+json)$/i.test(mediaType)) {
        throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
      }
      try {
        return await request.json();
      } catch (error) {
        if (error instanceof SyntaxError) throw new ApiError("INVALID_JSON");
        throw error;
      }
    }
  }
}

export function validate<Source extends RequestSource, Schema extends z.ZodType<object>>(
  source: Source,
  schema: Schema,
) {
  type Input = {
    in: { [Key in Source]: z.input<Schema> };
    out: { [Key in Source]: z.output<Schema> };
  };

  return createMiddleware<ApiEnv, string, Input>(async (c, next) => {
    const result = await schema.safeParseAsync(await readInput(c.req, source));
    if (!result.success) {
      throw new ApiError("VALIDATION_FAILED", result.error.issues.map(({ code }) => ({ code, field: source })));
    }
    c.req.addValidatedData(source, result.data);
    await next();
  });
}
