import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

/** Brings the test database up to the latest migration once per `npm test` (each test file wipes its rows itself). */
export default function setup() {
  let url = process.env.TEST_DATABASE_URL;
  if (!url && existsSync(".env")) {
    url = readFileSync(".env", "utf8").match(/^TEST_DATABASE_URL\s*=\s*"?([^"\n]+)"?/m)?.[1];
  }
  if (!url) throw new Error("Set TEST_DATABASE_URL in .env to run tests");
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL must contain 'test' so we never wipe your real data");
  execSync("npx prisma migrate deploy", {
    stdio: "ignore",
    env: { ...process.env, DATABASE_URL: url },
  });
}
