import type { RequestHandler } from "express";
import type { ZodTypeAny, z } from "zod";
import { badRequest } from "../lib/errors.js";

/** Validates req.body and replaces it with the parsed (typed, trimmed) value. */
export const validate =
  (schema: ZodTypeAny): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
      return next(badRequest(issues[0]?.message ?? "Invalid input", issues));
    }
    req.body = result.data;
    next();
  };

export type Body<S extends ZodTypeAny> = z.infer<S>;
