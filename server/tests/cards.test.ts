import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addMember, api, makeBoard, makeUser, prisma, resetDb } from "./helpers.js";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function setup() {
  const owner = await makeUser();
  const b = await makeBoard(owner.auth);
  const [todo, doing] = b.lists;
  const add = async (listId: string, title: string, extra: object = {}) =>
    (await api().post(`/api/lists/${listId}/cards`).set(owner.auth).send({ title, ...extra })).body.card;
  const order = async (listId: string) => {
    const full = await api().get(`/api/boards/${b.board.id}`).set(owner.auth);
    return full.body.cards.filter((c: { listId: string }) => c.listId === listId).map((c: { title: string }) => c.title);
  };
  return { owner, b, todo, doing, add, order };
}

describe("cards", () => {
  it("appends new cards at the end and can insert between two cards", async () => {
    const { todo, add, order } = await setup();
    const a = await add(todo.id, "A");
    const c = await add(todo.id, "C");
    await add(todo.id, "B", { prevId: a.id, nextId: c.id });
    await add(todo.id, "Top", { nextId: a.id });
    expect(await order(todo.id)).toEqual(["Top", "A", "B", "C"]);
  });

  it("moves cards within and across lists and logs the move", async () => {
    const { owner, b, todo, doing, add, order } = await setup();
    const a = await add(todo.id, "A");
    const bb = await add(todo.id, "B");
    const c = await add(todo.id, "C");
    // C to the top of the same list
    await api().post(`/api/cards/${c.id}/move`).set(owner.auth).send({ listId: todo.id, nextId: a.id });
    expect(await order(todo.id)).toEqual(["C", "A", "B"]);
    // A into the empty "In progress" list
    const moved = await api().post(`/api/cards/${a.id}/move`).set(owner.auth).send({ listId: doing.id });
    expect(moved.body.card.listId).toBe(doing.id);
    expect(moved.body.card.version).toBe(2);
    expect(await order(todo.id)).toEqual(["C", "B"]);
    expect(await order(doing.id)).toEqual(["A"]);
    // B after A in the other list
    await api().post(`/api/cards/${bb.id}/move`).set(owner.auth).send({ listId: doing.id, prevId: a.id });
    expect(await order(doing.id)).toEqual(["A", "B"]);

    const act = await api().get(`/api/boards/${b.board.id}/activity`).set(owner.auth);
    const move = act.body.items.find((x: { type: string }) => x.type === "card.moved");
    expect(move.data).toMatchObject({ title: "B", from: "To do", to: "In progress" });
  });

  it("rejects bad neighbours and cross-board moves", async () => {
    const { owner, todo, doing, add } = await setup();
    const a = await add(todo.id, "A");
    const z = await add(doing.id, "Z");
    const bad = await api().post(`/api/cards/${a.id}/move`).set(owner.auth).send({ listId: todo.id, prevId: z.id });
    expect(bad.status).toBe(400);
    const other = await makeBoard(owner.auth, "Other");
    const cross = await api().post(`/api/cards/${a.id}/move`).set(owner.auth).send({ listId: other.lists[0].id });
    expect(cross.status).toBe(400);
  });

  it("keeps order correct after many inserts in the same gap (rebalancing)", async () => {
    const { todo, add, order } = await setup();
    const first = await add(todo.id, "first");
    const last = await add(todo.id, "last");
    let prev = first.id;
    const names: string[] = [];
    for (let i = 0; i < 60; i++) {
      const c = await add(todo.id, `n${i}`, { prevId: prev, nextId: last.id });
      prev = c.id;
      names.push(`n${i}`);
    }
    expect(await order(todo.id)).toEqual(["first", ...names, "last"]);
  });

  it("updates details, labels, assignees and due date, with validation", async () => {
    const { owner, b, todo, add } = await setup();
    const m = await makeUser();
    const stranger = await makeUser();
    await addMember(owner.auth, b.board.id, m.user.username);
    const c = await add(todo.id, "Card");
    const label = b.labels[0].id;
    const r = await api()
      .patch(`/api/cards/${c.id}`)
      .set(owner.auth)
      .send({ description: "Details", dueDate: "2027-01-10T00:00:00.000Z", labelIds: [label], assigneeIds: [m.user.id, owner.user.id] });
    expect(r.status).toBe(200);
    expect(r.body.card).toMatchObject({ description: "Details", labelIds: [label] });
    expect(r.body.card.assigneeIds.sort()).toEqual([m.user.id, owner.user.id].sort());
    expect(new Date(r.body.card.dueDate).toISOString()).toBe("2027-01-10T00:00:00.000Z");

    expect((await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ assigneeIds: [stranger.user.id] })).status).toBe(400);
    expect((await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ labelIds: ["nope"] })).status).toBe(400);
    expect((await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ title: "" })).status).toBe(400);

    const cleared = await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ dueDate: null, completed: true });
    expect(cleared.body.card).toMatchObject({ dueDate: null, completed: true });
  });

  it("detects edit conflicts with the version number", async () => {
    const { owner, todo, add } = await setup();
    const c = await add(todo.id, "Card");
    const first = await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ title: "Mine", version: 1 });
    expect(first.status).toBe(200);
    const stale = await api().patch(`/api/cards/${c.id}`).set(owner.auth).send({ title: "Theirs", version: 1 });
    expect(stale.status).toBe(409);
  });

  it("handles comments with author-only edits", async () => {
    const { owner, b, todo, add } = await setup();
    const m = await makeUser();
    const v = await makeUser();
    await addMember(owner.auth, b.board.id, m.user.username);
    await addMember(owner.auth, b.board.id, v.user.username, "VIEWER");
    const c = await add(todo.id, "Card");
    const com = await api().post(`/api/cards/${c.id}/comments`).set(m.auth).send({ body: "Looks good" });
    expect(com.status).toBe(201);
    expect((await api().post(`/api/cards/${c.id}/comments`).set(v.auth).send({ body: "hi" })).status).toBe(403);
    expect((await api().patch(`/api/comments/${com.body.comment.id}`).set(owner.auth).send({ body: "edited" })).status).toBe(403);
    expect((await api().patch(`/api/comments/${com.body.comment.id}`).set(m.auth).send({ body: "Edited" })).body.comment.body).toBe("Edited");
    const detail = await api().get(`/api/cards/${c.id}`).set(v.auth);
    expect(detail.body.comments).toHaveLength(1);
    expect(detail.body.card.commentCount).toBe(1);
    // board owner may delete any comment (moderation)
    expect((await api().delete(`/api/comments/${com.body.comment.id}`).set(owner.auth)).status).toBe(204);
  });

  it("searches and filters", async () => {
    const { owner, b, todo, add } = await setup();
    const a = await add(todo.id, "Fix login bug", { description: "OTP not arriving" });
    await add(todo.id, "Write docs");
    await api().patch(`/api/cards/${a.id}`).set(owner.auth).send({ labelIds: [b.labels[0].id], dueDate: new Date(Date.now() - 864e5).toISOString() });
    const q = (s: string) => api().get(`/api/boards/${b.board.id}/search?${s}`).set(owner.auth);
    expect((await q("q=otp")).body.cards.map((c: { title: string }) => c.title)).toEqual(["Fix login bug"]);
    expect((await q(`labelId=${b.labels[0].id}`)).body.cards).toHaveLength(1);
    expect((await q("due=overdue")).body.cards).toHaveLength(1);
    expect((await q("due=none")).body.cards.map((c: { title: string }) => c.title)).toEqual(["Write docs"]);
  });

  it("pages through the activity log", async () => {
    const { owner, b, todo, add } = await setup();
    for (let i = 0; i < 7; i++) await add(todo.id, `c${i}`);
    const p1 = await api().get(`/api/boards/${b.board.id}/activity?limit=5`).set(owner.auth);
    expect(p1.body.items).toHaveLength(5);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await api().get(`/api/boards/${b.board.id}/activity?limit=5&cursor=${p1.body.nextCursor}`).set(owner.auth);
    expect(p2.body.items).toHaveLength(3); // 7 cards + board.created
    expect(p2.body.nextCursor).toBeNull();
  });

  it("renames, reorders and deletes lists", async () => {
    const { owner, b, todo, add } = await setup();
    await add(todo.id, "x");
    const lists = b.lists;
    await api().patch(`/api/lists/${lists[3].id}`).set(owner.auth).send({ title: "Shipped", nextId: lists[0].id });
    const full = await api().get(`/api/boards/${b.board.id}`).set(owner.auth);
    expect(full.body.lists.map((l: { title: string }) => l.title)).toEqual(["Shipped", "To do", "In progress", "Review"]);
    const nl = await api().post(`/api/boards/${b.board.id}/lists`).set(owner.auth).send({ title: "Backlog" });
    expect(nl.status).toBe(201);
    expect((await api().delete(`/api/lists/${todo.id}`).set(owner.auth)).status).toBe(204);
    expect(await prisma.card.count()).toBe(0);
  });
});
