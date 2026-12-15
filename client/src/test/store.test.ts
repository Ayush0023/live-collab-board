import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoard } from "../store/board";
import { card } from "./factory";

function mockFetch(handler: (url: string, init: RequestInit) => { status: number; body?: unknown }) {
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    const r = handler(url, init);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => {
  useBoard.getState().reset();
  useBoard.setState({
    boardId: "b", status: "ready", myRole: "MEMBER",
    lists: { l1: { id: "l1", boardId: "b", title: "To do", position: 1024 }, l2: { id: "l2", boardId: "b", title: "Done", position: 2048 } },
    cards: { a: card({ id: "a", position: 1024 }), b: card({ id: "b", position: 2048 }) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("board store", () => {
  it("moves a card at once and keeps the server's answer", async () => {
    const fetch = mockFetch(() => ({ status: 200, body: { card: card({ id: "a", listId: "l2", position: 1024, version: 2 }) } }));
    const p = useBoard.getState().moveCard("a", "l2", null, null);
    expect(useBoard.getState().cards.a.listId).toBe("l2"); // optimistic, before the server answers
    await p;
    expect(useBoard.getState().cards.a.version).toBe(2);
    expect(fetch.mock.calls[0][0]).toContain("/cards/a/move");
  });

  it("puts the card back when the move fails", async () => {
    mockFetch(() => ({ status: 403, body: { error: "Viewers can't edit" } }));
    await useBoard.getState().moveCard("a", "l2", null, null);
    expect(useBoard.getState().cards.a.listId).toBe("l1");
  });

  it("shows a new card straight away, then swaps in the saved one", async () => {
    mockFetch(() => ({ status: 201, body: { card: card({ id: "real", title: "New", position: 3072 }) } }));
    const p = useBoard.getState().createCard("l1", "New");
    const temp = Object.values(useBoard.getState().cards).find((c) => c.pending);
    expect(temp?.title).toBe("New");
    await p;
    const cards = useBoard.getState().cards;
    expect(cards.real).toBeDefined();
    expect(Object.values(cards).some((c) => c.pending)).toBe(false);
  });

  it("loads the latest version when someone else edited first", async () => {
    mockFetch((_url, init) =>
      init.method === "PATCH"
        ? { status: 409, body: { error: "Card changed" } }
        : { status: 200, body: { card: card({ id: "a", title: "Their title", version: 5 }) } },
    );
    const ok = await useBoard.getState().updateCard("a", { title: "My title" }, { checkVersion: true });
    expect(ok).toBe(false);
    expect(useBoard.getState().cards.a.title).toBe("Their title");
  });

  it("ignores stale live updates", () => {
    useBoard.getState().applyCard(card({ id: "a", title: "v3", version: 3 }));
    useBoard.getState().applyCard(card({ id: "a", title: "v2", version: 2 }));
    expect(useBoard.getState().cards.a.title).toBe("v3");
  });

  it("drops a deleted label from every card", () => {
    useBoard.setState({ cards: { a: card({ id: "a", labelIds: ["x", "y"] }) }, labels: { x: { id: "x", boardId: "b", name: "Bug", color: "#f00000" } } });
    useBoard.getState().applyLabelDeleted("x");
    expect(useBoard.getState().cards.a.labelIds).toEqual(["y"]);
    expect(useBoard.getState().labels.x).toBeUndefined();
  });
});
