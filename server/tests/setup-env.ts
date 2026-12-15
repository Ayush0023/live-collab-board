import { readFileSync, existsSync } from "node:fs";

// Point Prisma at the TEST database before anything imports it.
process.env.NODE_ENV = "test";
if (!process.env.TEST_DATABASE_URL && existsSync(".env")) {
  const m = readFileSync(".env", "utf8").match(/^TEST_DATABASE_URL\s*=\s*"?([^"\n]+)"?/m);
  if (m) process.env.TEST_DATABASE_URL = m[1];
}
if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL in .env to run tests");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ??= "test-secret-test-secret-test-secret";
