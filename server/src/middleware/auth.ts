import type { RequestHandler } from "express";
import { tokenFromRequest, verifyToken } from "../lib/auth.js";
import { unauthorized } from "../lib/errors.js";
import { prisma } from "../db.js";

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = tokenFromRequest(req.headers.cookie, req.headers.authorization);
  const payload = token ? verifyToken(token) : null;
  if (!payload) return next(unauthorized());
  const exists = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true } });
  if (!exists) return next(unauthorized("Your account no longer exists"));
  req.userId = payload.sub;
  const sid = req.header("x-socket-id");
  if (sid && sid.length < 64) req.socketId = sid;
  next();
};
