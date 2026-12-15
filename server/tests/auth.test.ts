import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { api, prisma, resetDb } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const good = { email: "Riya@Test.dev", username: "Riya_K", name: "Riya", password: "secret123" };

describe("auth", () => {
  it("registers, normalises email/username, sets an httpOnly cookie and hides the hash", async () => {
    const r = await api().post("/api/auth/register").send(good);
    expect(r.status).toBe(201);
    expect(r.body.user).toMatchObject({ email: "riya@test.dev", username: "riya_k", name: "Riya" });
    expect(r.body.user.passwordHash).toBeUndefined();
    const cookie = String(r.headers["set-cookie"]);
    expect(cookie).toMatch(/lcb_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    const stored = await prisma.user.findUniqueOrThrow({ where: { username: "riya_k" } });
    expect(stored.passwordHash).not.toBe(good.password);
    expect(stored.passwordHash.startsWith("$2")).toBe(true);
  });

  it("rejects duplicates and weak input", async () => {
    await api().post("/api/auth/register").send(good);
    const dupEmail = await api().post("/api/auth/register").send({ ...good, username: "other" });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.message).toMatch(/email/);
    const dupUser = await api().post("/api/auth/register").send({ ...good, email: "x@test.dev" });
    expect(dupUser.status).toBe(409);
    const weak = await api().post("/api/auth/register").send({ ...good, email: "y@test.dev", username: "yy1", password: "short" });
    expect(weak.status).toBe(400);
    const badName = await api().post("/api/auth/register").send({ ...good, email: "z@test.dev", username: "a b" });
    expect(badName.status).toBe(400);
  });

  it("logs in with email or username, and the cookie works for /me", async () => {
    await api().post("/api/auth/register").send(good);
    const byUser = await api().post("/api/auth/login").send({ identifier: "riya_k", password: "secret123" });
    expect(byUser.status).toBe(200);
    const byEmail = await api().post("/api/auth/login").send({ identifier: "RIYA@test.dev", password: "secret123" });
    expect(byEmail.status).toBe(200);
    const cookie = byEmail.headers["set-cookie"];
    const me = await api().get("/api/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe("riya_k");
  });

  it("gives one vague error for wrong password and unknown user", async () => {
    await api().post("/api/auth/register").send(good);
    const wrong = await api().post("/api/auth/login").send({ identifier: "riya_k", password: "nope12345" });
    const none = await api().post("/api/auth/login").send({ identifier: "ghost", password: "nope12345" });
    expect(wrong.status).toBe(401);
    expect(none.status).toBe(401);
    expect(wrong.body.error.message).toBe(none.body.error.message);
  });

  it("protects routes and rejects tampered tokens", async () => {
    expect((await api().get("/api/boards")).status).toBe(401);
    const r = await api().post("/api/auth/register").send(good);
    const bad = r.body.token.slice(0, -2) + "xx";
    expect((await api().get("/api/boards").set("authorization", `Bearer ${bad}`)).status).toBe(401);
  });

  it("updates profile and logs out", async () => {
    const r = await api().post("/api/auth/register").send(good);
    const auth = { authorization: `Bearer ${r.body.token}` };
    const up = await api().patch("/api/auth/me").set(auth).send({ name: "Riya K", avatarColor: "#123456" });
    expect(up.body.user).toMatchObject({ name: "Riya K", avatarColor: "#123456" });
    const out = await api().post("/api/auth/logout");
    expect(out.status).toBe(204);
    expect(String(out.headers["set-cookie"])).toMatch(/lcb_token=;/);
  });
});
