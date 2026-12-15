import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { hashPassword, randomAvatarColor, signToken, verifyPassword } from "../lib/auth.js";
import { conflict, unauthorized } from "../lib/errors.js";
import { publicUserSelect } from "../lib/serialize.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

export const authRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "rate_limited", message: "Too many attempts, try again in a few minutes" } },
});

const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "Username: 3-20 letters, numbers or _"),
  name: z.string().trim().min(1, "Name is required").max(60),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long")
    .regex(/[A-Za-z]/, "Password needs a letter")
    .regex(/[0-9]/, "Password needs a number"),
});

const LoginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1, "Enter your email or username"),
  password: z.string().min(1, "Enter your password"),
});

const UpdateMeSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

function setAuthCookie(res: Response, token: string) {
  res.cookie(config.cookieName, token, {
    httpOnly: true, // JS can't read it -> safe from XSS token theft
    // "lax" works when the API and the React app share one site (dev proxy, or the one-service deploy).
    // Set CROSS_SITE_COOKIES=true only if you host them on different domains (needs HTTPS).
    sameSite: config.crossSiteCookies ? "none" : "lax",
    secure: config.secureCookies,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

authRouter.post("/register", limiter, validate(RegisterSchema), async (req, res) => {
  const { email, username, name, password } = req.body as z.infer<typeof RegisterSchema>;
  const taken = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] }, select: { email: true } });
  if (taken) throw conflict(taken.email === email ? "That email is already registered" : "That username is taken");
  const user = await prisma.user.create({
    data: { email, username, name, passwordHash: await hashPassword(password), avatarColor: randomAvatarColor() },
    select: { ...publicUserSelect, email: true },
  });
  const token = signToken(user.id);
  setAuthCookie(res, token);
  res.status(201).json({ user, token });
});

authRouter.post("/login", limiter, validate(LoginSchema), async (req, res) => {
  const { identifier, password } = req.body as z.infer<typeof LoginSchema>;
  const user = await prisma.user.findFirst({ where: { OR: [{ email: identifier }, { username: identifier }] } });
  // Same message for "no user" and "wrong password" so attackers can't find valid accounts.
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw unauthorized("Wrong email/username or password");
  const token = signToken(user.id);
  setAuthCookie(res, token);
  const { passwordHash: _omit, createdAt: _c, ...safe } = user;
  res.json({ user: safe, token });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(config.cookieName, { path: "/", sameSite: config.crossSiteCookies ? "none" : "lax", secure: config.secureCookies });
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.userId },
    select: { ...publicUserSelect, email: true },
  });
  res.json({ user });
});

authRouter.patch("/me", requireAuth, validate(UpdateMeSchema), async (req, res) => {
  const user = await prisma.user.update({
    where: { id: req.userId },
    data: req.body,
    select: { ...publicUserSelect, email: true },
  });
  res.json({ user });
});
