import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";
import { HttpError } from "../lib/errors.js";
import { config } from "../config.js";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") return res.status(404).json({ error: { code: "not_found", message: "Not found" } });
    if (err.code === "P2002") return res.status(409).json({ error: { code: "conflict", message: "Already exists" } });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "bad_json", message: "Invalid JSON body" } });
  }
  if (!config.isTest) console.error(err);
  res.status(500).json({ error: { code: "server_error", message: "Something went wrong" } });
};
