import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addMember, api, makeBoard, makeUser, prisma, resetDb } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("boards", () => {
  it("creates a kanban board with default lists, labels and the creator as owner", async () => {
    const { auth } = await makeUser();
    const b = await makeBoard(auth, "Launch");
    expect(b.lists.map((l) => l.title)).toEqual(["To do", "In progress", "Review", "Done"]);
    expect(b.labels.length).toBeGreaterThan(0);
    const full = await api().get(`/api/boards/${b.board.id}`).set(auth);
    expect(full.body.myRole).toBe("OWNER");
    const list = await api().get("/api/boards").set(auth);
    expect(list.body.boards).toHaveLength(1);
    expect(list.body.boards[0]).toMatchObject({ title: "Launch", role: "OWNER", memberCount: 1 });
  });

  it("can start empty", async () => {
    const { auth } = await makeUser();
    const r = await api().post("/api/boards").set(auth).send({ title: "Blank", template: "empty" });
    const full = await api().get(`/api/boards/${r.body.board.id}`).set(auth);
    expect(full.body.lists).toHaveLength(0);
  });

  it("hides boards from non-members (404, not 403)", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const board = await makeBoard(a.auth);
    expect((await api().get(`/api/boards/${board.board.id}`).set(b.auth)).status).toBe(404);
    expect((await api().get("/api/boards").set(b.auth)).body.boards).toHaveLength(0);
  });

  it("enforces roles: viewer reads only, member edits, only owner manages", async () => {
    const owner = await makeUser();
    const member = await makeUser();
    const viewer = await makeUser();
    const b = await makeBoard(owner.auth);
    const id = b.board.id;
    await addMember(owner.auth, id, member.user.username, "MEMBER");
    await addMember(owner.auth, id, viewer.user.username, "VIEWER");
    const listId = b.lists[0].id;

    expect((await api().get(`/api/boards/${id}`).set(viewer.auth)).status).toBe(200);
    const vCard = await api().post(`/api/lists/${listId}/cards`).set(viewer.auth).send({ title: "x" });
    expect(vCard.status).toBe(403);
    expect((await api().post(`/api/lists/${listId}/cards`).set(member.auth).send({ title: "ok" })).status).toBe(201);

    expect((await api().patch(`/api/boards/${id}`).set(member.auth).send({ title: "Hacked" })).status).toBe(403);
    expect((await api().post(`/api/boards/${id}/invites`).set(member.auth).send({})).status).toBe(403);
    expect((await api().delete(`/api/boards/${id}`).set(member.auth)).status).toBe(403);

    const renamed = await api().patch(`/api/boards/${id}`).set(owner.auth).send({ title: "Renamed", color: "#112233" });
    expect(renamed.body.board).toMatchObject({ title: "Renamed", color: "#112233" });
  });

  it("manages members: add by username, change role, remove, leave", async () => {
    const owner = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(owner.auth);
    const id = b.board.id;

    expect((await api().post(`/api/boards/${id}/members`).set(owner.auth).send({ username: "nobody" })).status).toBe(404);
    await addMember(owner.auth, id, m.user.username);
    expect((await api().post(`/api/boards/${id}/members`).set(owner.auth).send({ username: m.user.username })).status).toBe(409);

    const role = await api().patch(`/api/boards/${id}/members/${m.user.id}`).set(owner.auth).send({ role: "VIEWER" });
    expect(role.body.member.role).toBe("VIEWER");
    const cantPromote = await api().patch(`/api/boards/${id}/members/${m.user.id}`).set(owner.auth).send({ role: "OWNER" });
    expect(cantPromote.status).toBe(400);
    expect((await api().patch(`/api/boards/${id}/members/${owner.user.id}`).set(owner.auth).send({ role: "VIEWER" })).status).toBe(403);

    expect((await api().delete(`/api/boards/${id}/members/me`).set(owner.auth)).status).toBe(403);
    expect((await api().delete(`/api/boards/${id}/members/me`).set(m.auth)).status).toBe(204);
    expect((await api().get(`/api/boards/${id}`).set(m.auth)).status).toBe(404);

    await addMember(owner.auth, id, m.user.username);
    expect((await api().delete(`/api/boards/${id}/members/${m.user.id}`).set(owner.auth)).status).toBe(204);
    const members = await api().get(`/api/boards/${id}/members`).set(owner.auth);
    expect(members.body.members).toHaveLength(1);
  });

  it("removing a member also unassigns them from cards", async () => {
    const owner = await makeUser();
    const m = await makeUser();
    const b = await makeBoard(owner.auth);
    await addMember(owner.auth, b.board.id, m.user.username);
    const c = await api().post(`/api/lists/${b.lists[0].id}/cards`).set(owner.auth).send({ title: "t" });
    await api().patch(`/api/cards/${c.body.card.id}`).set(owner.auth).send({ assigneeIds: [m.user.id] });
    await api().delete(`/api/boards/${b.board.id}/members/${m.user.id}`).set(owner.auth);
    const card = await api().get(`/api/cards/${c.body.card.id}`).set(owner.auth);
    expect(card.body.card.assigneeIds).toEqual([]);
  });

  it("deletes a board and everything in it", async () => {
    const { auth } = await makeUser();
    const b = await makeBoard(auth);
    await api().post(`/api/lists/${b.lists[0].id}/cards`).set(auth).send({ title: "t" });
    expect((await api().delete(`/api/boards/${b.board.id}`).set(auth)).status).toBe(204);
    expect(await prisma.card.count()).toBe(0);
    expect(await prisma.list.count()).toBe(0);
  });

  it("manages labels", async () => {
    const { auth } = await makeUser();
    const b = await makeBoard(auth);
    const l = await api().post(`/api/boards/${b.board.id}/labels`).set(auth).send({ name: "QA", color: "#00ff00" });
    expect(l.status).toBe(201);
    expect((await api().post(`/api/boards/${b.board.id}/labels`).set(auth).send({ name: "QA", color: "#00ff00" })).status).toBe(409);
    const up = await api().patch(`/api/labels/${l.body.label.id}`).set(auth).send({ name: "Testing" });
    expect(up.body.label.name).toBe("Testing");
    expect((await api().delete(`/api/labels/${l.body.label.id}`).set(auth)).status).toBe(204);
  });

  it("returns a 404 json for unknown routes and 400 for bad json", async () => {
    const { auth } = await makeUser();
    expect((await api().get("/api/nope").set(auth)).body.error.code).toBe("not_found");
    const bad = await api().post("/api/boards").set(auth).set("content-type", "application/json").send("{bad");
    expect(bad.status).toBe(400);
  });
});
