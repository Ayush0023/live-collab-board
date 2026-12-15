import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

export interface TokenPayload {
  sub: string; // user id
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, config.isTest ? 4 : 11);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export function signToken(userId: string) {
  return jwt.sign({ sub: userId } satisfies TokenPayload, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const p = jwt.verify(token, config.jwtSecret);
    if (typeof p === "object" && typeof p.sub === "string") return { sub: p.sub };
    return null;
  } catch {
    return null;
  }
}

/** Reads the JWT from the httpOnly cookie or an `Authorization: Bearer` header. */
export function tokenFromRequest(cookieHeader: string | undefined, authHeader: string | undefined) {
  if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === config.cookieName) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

const COLORS = ["#2ee6a6", "#38bdf8", "#a78bfa", "#f472b6", "#fb923c", "#facc15", "#34d399", "#60a5fa", "#f87171"];
export const randomAvatarColor = () => COLORS[Math.floor(Math.random() * COLORS.length)];
