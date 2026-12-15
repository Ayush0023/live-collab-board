import { describe, expect, it } from "vitest";
import { handle, registerSocket, socketJoin } from "../demo/server";

// The preview build's in-browser server should behave like the real API for the main flows.
describe("preview server", () => {
  it("logs in, loads a board and sends live moves to other sockets", async () => {
    await expect(handle("GET", "/boards", undefined)).rejects.toMatchObject({ status: 401 });
    await handle("POST", "/auth/login", { identifier: "demo", password: "demo1234" });
    const { boards } = (await handle("GET", "/boards", undefined)) as { boards: { id: string; title: string }[] };
    const b = boards.find((x) => x.title === "Product launch")!;
    const full = (await handle("GET", `/boards/${b.id}`, undefined)) as { lists: { id: string }[]; cards: { id: string; listId: string }[]; myRole: string };
    expect(full.myRole).toBe("OWNER");
    expect(full.cards.length).toBe(11);

    const seen: string[] = [];
    registerSocket("s1", "u_demo", (ev) => seen.push(ev));
    expect(socketJoin("s1", b.id)).toMatchObject({ ok: true });
    const card = full.cards[0];
    const done = full.lists.at(-1)!;
    const r = (await handle("POST", `/cards/${card.id}/move`, { listId: done.id, prevId: null, nextId: null }, "other")) as { card: { listId: string; version: number } };
    expect(r.card.listId).toBe(done.id);
    await new Promise((res) => setTimeout(res, 60));
    expect(seen).toContain("card:moved");
    expect(seen).toContain("activity:new");

    await expect(handle("PATCH", `/cards/${card.id}`, { title: "x", version: 1 }, null)).rejects.toMatchObject({ status: 409 });
  });
});
