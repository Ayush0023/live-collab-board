import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/db.js";

export const app = createApp();
export const api = () => request(app);

export async function resetDb() {
  // Users cascade to everything else.
  await prisma.$executeRawUnsafe('TRUNCATE "User" CASCADE');
}

let n = 0;
export async function makeUser(name?: string) {
  n += 1;
  const username = name ?? `user${n}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await api()
    .post("/api/auth/register")
    .send({ email: `${username}@test.dev`, username, name: username, password: "secret123" });
  if (res.status !== 201) throw new Error(`register failed: ${JSON.stringify(res.body)}`);
  const token: string = res.body.token;
  const auth = { authorization: `Bearer ${token}` };
  return { user: res.body.user as { id: string; username: string; name: string }, token, auth };
}

export async function makeBoard(auth: Record<string, string>, title = "Test board") {
  const res = await api().post("/api/boards").set(auth).send({ title });
  const full = await api().get(`/api/boards/${res.body.board.id}`).set(auth);
  return full.body as {
    board: { id: string };
    lists: Array<{ id: string; title: string }>;
    labels: Array<{ id: string; name: string }>;
  };
}

export async function addMember(ownerAuth: Record<string, string>, boardId: string, username: string, role: "MEMBER" | "VIEWER" = "MEMBER") {
  const r = await api().post(`/api/boards/${boardId}/members`).set(ownerAuth).send({ username, role });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
}

export { prisma };
