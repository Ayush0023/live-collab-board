import { readFileSync, existsSync } from "node:fs";

// Tiny .env loader so we don't need the dotenv package.
function loadEnv(path = ".env") {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const key = m[1];
    const value = m[2].replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnv();

const isProd = process.env.NODE_ENV === "production";
const jwtSecret = process.env.JWT_SECRET ?? "dev-only-secret-change-me";
if (isProd && jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}

export const config = {
  isProd,
  isTest: process.env.NODE_ENV === "test",
  port: Number(process.env.PORT ?? 4000),
  jwtSecret,
  jwtExpiresIn: "7d" as const,
  cookieName: "lcb_token",
  crossSiteCookies: process.env.CROSS_SITE_COOKIES === "true",
  // Secure cookies need https. Production hosts give you https; set COOKIE_SECURE=false to run the
  // production build over plain http (for example `docker compose up` on your laptop).
  secureCookies: process.env.CROSS_SITE_COOKIES === "true" || (isProd && process.env.COOKIE_SECURE !== "false"),
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};
