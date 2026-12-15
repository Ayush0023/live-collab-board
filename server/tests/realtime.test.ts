import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { io as connect, type Socket } from "socket.io-client";
import { app, addMember, makeBoard, makeUser, prisma, resetDb } from "./helpers.js";
import { closeRealtime, initRealtime } from "../src/realtime/io.js";

let server: Server;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  server = createServer(app);
  initRealtime(server);
  await new Promise<void>((r) => server.listen(0, r));
  url = `http://localhost:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await closeRealtime();
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});
beforeEach(async () => {
  sockets.splice(0).forEach((s) => s.disconnect());
  await resetDb();
});

function client(token?: string) {
  const s = connect(url, { auth: token ? { token } : {}, transports: ["websocket"], forceNew: true, reconnection: false });
  sockets.push(s);
  return s;
}
const connected = (s: Socket) =>
  new Promise<void>((res, rej) => {
    s.on("connect", () => res());
    s.on("connect_error", rej);
  });
const join = (s: Socket, boardId: string) =>
  new Promise<{ ok: boolean; users?: Array<{ id: string; cardId: string | null }>; error?: string }>((r) => s.emit("board:join", boardId, r));
const next = <T = unknown>(s: Socket, event: string, ms = 3000) =>
  new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout waiting for ${event}`)), ms);
    s.once(event, (p: T) => {
      clearTimeout(t);
      res(p);
    });
  });
const silent = (s: Socket, event: string, ms = 400) =>
  new Promise<boolean>((res) => {
    const h = () => res(false);
    s.once(event, h);
    setTimeout(() => {
      s.off(event, h);
      res(true);
    }, ms);
  });

describe("real-time", () => {
  it("rejects sockets without a valid token", async () => {
    const s = client("nope");
    await expect(connected(s)).rejects.toThrow(/unauthorized/);
  });

  it("only lets members join a board room", async () => {
    const a = await makeUser();
    const out = await makeUser();
    const b = await makeBoard(a.auth);
    const s = client(out.token);
    await connected(s);
    expect(await join(s, b.board.id)).toMatchObject({ ok: false, error: "not_found" });
  });

  it("sends a card move to other members instantly, but not back to the tab that made it", async () => {
    const a = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(a.auth);
    await addMember(a.auth, b.board.id, m.user.username);
    const card = (await request(app).post(`/api/lists/${b.lists[0].id}/cards`).set(a.auth).send({ title: "Live" })).body.card;

    const sa = client(a.token);
    const sm = client(m.token);
    await Promise.all([connected(sa), connected(sm)]);
    await join(sa, b.board.id);
    await join(sm, b.board.id);

    const gotByMember = next<{ id: string; listId: string }>(sm, "card:moved");
    const echoToSender = silent(sa, "card:moved");
    await request(app)
      .post(`/api/cards/${card.id}/move`)
      .set(a.auth)
      .set("x-socket-id", sa.id!)
      .send({ listId: b.lists[1].id });

    const moved = await gotByMember;
    expect(moved).toMatchObject({ id: card.id, listId: b.lists[1].id });
    expect(await echoToSender).toBe(true);
  });

  it("broadcasts new cards, comments and activity", async () => {
    const a = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(a.auth);
    await addMember(a.auth, b.board.id, m.user.username);
    const sm = client(m.token);
    await connected(sm);
    await join(sm, b.board.id);

    const created = next<{ title: string }>(sm, "card:upserted");
    const activity = next<{ type: string; actor: { id: string } }>(sm, "activity:new");
    const r = await request(app).post(`/api/lists/${b.lists[0].id}/cards`).set(a.auth).send({ title: "Hello" });
    expect((await created).title).toBe("Hello");
    expect(await activity).toMatchObject({ type: "card.created", actor: { id: a.user.id } });

    const com = next<{ body: string }>(sm, "comment:upserted");
    await request(app).post(`/api/cards/${r.body.card.id}/comments`).set(a.auth).send({ body: "Nice" });
    expect((await com).body).toBe("Nice");
  });

  it("tracks presence and which card someone has open", async () => {
    const a = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(a.auth);
    await addMember(a.auth, b.board.id, m.user.username);
    const sa = client(a.token);
    await connected(sa);
    const first = await join(sa, b.board.id);
    expect(first.users?.map((u) => u.id)).toEqual([a.user.id]);

    const sm = client(m.token);
    await connected(sm);
    const update = next<{ users: Array<{ id: string }> }>(sa, "presence:update");
    await join(sm, b.board.id);
    expect((await update).users.map((u) => u.id).sort()).toEqual([a.user.id, m.user.id].sort());

    const focus = next<{ users: Array<{ id: string; cardId: string | null }> }>(sa, "presence:update");
    sm.emit("card:focus", "card123");
    expect((await focus).users.find((u) => u.id === m.user.id)?.cardId).toBe("card123");

    const gone = next<{ users: Array<{ id: string }> }>(sa, "presence:update");
    sm.disconnect();
    expect((await gone).users.map((u) => u.id)).toEqual([a.user.id]);
  });

  it("kicks a removed member out of the room", async () => {
    const a = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(a.auth);
    await addMember(a.auth, b.board.id, m.user.username);
    const sm = client(m.token);
    await connected(sm);
    await join(sm, b.board.id);
    const removed = next<{ boardId: string }>(sm, "board:removed");
    await request(app).delete(`/api/boards/${b.board.id}/members/${m.user.id}`).set(a.auth);
    expect((await removed).boardId).toBe(b.board.id);
    // and they stop getting updates
    const quiet = silent(sm, "card:upserted");
    await request(app).post(`/api/lists/${b.lists[0].id}/cards`).set(a.auth).send({ title: "secret" });
    expect(await quiet).toBe(true);
  });
});
