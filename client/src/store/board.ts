import { create } from "zustand";
import { ApiError, del, get, patch, post } from "../lib/api";
import { cardsInList, positionBetween, sortedLists } from "../lib/order";
import type { Board, Card, FullBoard, Label, List, Member, PresenceUser, Role } from "../lib/types";
import { toast } from "./toast";

/**
 * Live board state.
 * - Local actions update the store first (optimistic), then call the API, then replace with the
 *   server's copy. On error we roll back and show a toast.
 * - Socket events from other people go through the `apply*` functions.
 * - Each card has a `version`; we ignore an incoming copy that is older than what we have.
 */
export interface BoardState {
  boardId: string | null;
  status: "idle" | "loading" | "ready" | "error" | "gone";
  error?: string;
  board: Board | null;
  myRole: Role;
  members: Record<string, Member>;
  lists: Record<string, List>;
  labels: Record<string, Label>;
  cards: Record<string, Card>;
  presence: PresenceUser[];

  load: (boardId: string, silent?: boolean) => Promise<void>;
  reset: () => void;

  // incoming (socket)
  applyCard: (c: Card) => void;
  applyCardDeleted: (id: string) => void;
  applyList: (l: List) => void;
  applyListDeleted: (id: string) => void;
  applyLabel: (l: Label) => void;
  applyLabelDeleted: (id: string) => void;
  applyMember: (m: Member) => void;
  applyMemberRemoved: (userId: string) => void;
  applyBoard: (b: Board) => void;
  setPresence: (u: PresenceUser[]) => void;
  setGone: () => void;

  // outgoing (optimistic)
  createCard: (listId: string, title: string) => Promise<void>;
  moveCard: (cardId: string, listId: string, prevId: string | null, nextId: string | null) => Promise<void>;
  updateCard: (cardId: string, patch: Partial<Pick<Card, "title" | "description" | "dueDate" | "completed" | "labelIds" | "assigneeIds">>, opts?: { checkVersion?: boolean }) => Promise<boolean>;
  deleteCard: (cardId: string) => Promise<void>;
  createList: (title: string) => Promise<void>;
  renameList: (listId: string, title: string) => Promise<void>;
  moveList: (listId: string, prevId: string | null, nextId: string | null) => Promise<void>;
  deleteList: (listId: string) => Promise<void>;
  updateBoard: (patch: Partial<Pick<Board, "title" | "description" | "color">>) => Promise<void>;
}

const keyed = <T extends { id: string }>(arr: T[]) => Object.fromEntries(arr.map((x) => [x.id, x])) as Record<string, T>;
const without = <T>(rec: Record<string, T>, id: string) => {
  const { [id]: _gone, ...rest } = rec;
  return rest;
};
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

const initial = {
  boardId: null,
  status: "idle" as const,
  error: undefined,
  board: null,
  myRole: "VIEWER" as Role,
  members: {},
  lists: {},
  labels: {},
  cards: {},
  presence: [],
};

export const useBoard = create<BoardState>((set, getState) => ({
  ...initial,

  load: async (boardId, silent = false) => {
    if (!silent) set({ ...initial, boardId, status: "loading" });
    try {
      const d = await get<FullBoard>(`/boards/${boardId}`);
      if (getState().boardId !== boardId) return; // user navigated away
      set({
        status: "ready",
        board: d.board,
        myRole: d.myRole,
        members: Object.fromEntries(d.members.map((m) => [m.id, m])),
        lists: keyed(d.lists),
        labels: keyed(d.labels),
        cards: keyed(d.cards),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) set({ status: "gone" });
      else set({ status: "error", error: errMsg(e) });
    }
  },
  reset: () => set(initial),

  applyCard: (c) => {
    const mine = getState().cards[c.id];
    if (mine && !mine.pending && mine.version > c.version) return; // stale
    set({ cards: { ...getState().cards, [c.id]: c } });
  },
  applyCardDeleted: (id) => set({ cards: without(getState().cards, id) }),
  applyList: (l) => set({ lists: { ...getState().lists, [l.id]: l } }),
  applyListDeleted: (id) => {
    const cards = Object.fromEntries(Object.entries(getState().cards).filter(([, c]) => c.listId !== id));
    set({ lists: without(getState().lists, id), cards });
  },
  applyLabel: (l) => set({ labels: { ...getState().labels, [l.id]: l } }),
  applyLabelDeleted: (id) => {
    const cards = Object.fromEntries(
      Object.entries(getState().cards).map(([k, c]) => [k, { ...c, labelIds: c.labelIds.filter((x) => x !== id) }]),
    );
    set({ labels: without(getState().labels, id), cards });
  },
  applyMember: (m) => set({ members: { ...getState().members, [m.id]: m } }),
  applyMemberRemoved: (userId) => {
    const cards = Object.fromEntries(
      Object.entries(getState().cards).map(([k, c]) => [k, { ...c, assigneeIds: c.assigneeIds.filter((x) => x !== userId) }]),
    );
    set({ members: without(getState().members, userId), cards });
  },
  applyBoard: (b) => set({ board: b }),
  setPresence: (presence) => set({ presence }),
  setGone: () => set({ status: "gone" }),

  createCard: async (listId, title) => {
    const s = getState();
    const list = cardsInList(s.cards, listId);
    const tempId = `temp-${Math.random().toString(36).slice(2)}`;
    const now = new Date().toISOString();
    const temp: Card = {
      id: tempId, boardId: s.boardId!, listId, title, description: "", position: positionBetween(list.at(-1)?.position ?? null, null),
      dueDate: null, completed: false, version: 0, createdById: "", createdAt: now, updatedAt: now,
      labelIds: [], assigneeIds: [], commentCount: 0, pending: true,
    };
    set({ cards: { ...s.cards, [tempId]: temp } });
    try {
      const { card } = await post<{ card: Card }>(`/lists/${listId}/cards`, { title });
      set({ cards: { ...without(getState().cards, tempId), [card.id]: card } });
    } catch (e) {
      set({ cards: without(getState().cards, tempId) });
      toast(errMsg(e), "error");
    }
  },

  moveCard: async (cardId, listId, prevId, nextId) => {
    const s = getState();
    const card = s.cards[cardId];
    if (!card) return;
    const prev = prevId ? s.cards[prevId]?.position ?? null : null;
    let next = nextId ? s.cards[nextId]?.position ?? null : null;
    if (prevId && !nextId) next = null;
    const position = positionBetween(prev, next);
    set({ cards: { ...s.cards, [cardId]: { ...card, listId, position } } });
    try {
      const { card: saved } = await post<{ card: Card }>(`/cards/${cardId}/move`, { listId, prevId, nextId });
      set({ cards: { ...getState().cards, [cardId]: saved } });
    } catch (e) {
      set({ cards: { ...getState().cards, [cardId]: card } });
      toast(`Couldn't move the card: ${errMsg(e)}`, "error");
    }
  },

  updateCard: async (cardId, changes, opts) => {
    const before = getState().cards[cardId];
    if (!before) return false;
    set({ cards: { ...getState().cards, [cardId]: { ...before, ...changes } } });
    try {
      const body = opts?.checkVersion ? { ...changes, version: before.version } : changes;
      const { card } = await patch<{ card: Card }>(`/cards/${cardId}`, body);
      set({ cards: { ...getState().cards, [cardId]: card } });
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const { card } = await get<{ card: Card }>(`/cards/${cardId}`);
        set({ cards: { ...getState().cards, [cardId]: card } });
        toast("Someone else just edited this card. You're now seeing their version.", "error");
      } else {
        set({ cards: { ...getState().cards, [cardId]: before } });
        toast(errMsg(e), "error");
      }
      return false;
    }
  },

  deleteCard: async (cardId) => {
    const before = getState().cards[cardId];
    set({ cards: without(getState().cards, cardId) });
    try {
      await del(`/cards/${cardId}`);
    } catch (e) {
      if (before) set({ cards: { ...getState().cards, [cardId]: before } });
      toast(errMsg(e), "error");
    }
  },

  createList: async (title) => {
    try {
      const { list } = await post<{ list: List }>(`/boards/${getState().boardId}/lists`, { title });
      getState().applyList(list);
    } catch (e) {
      toast(errMsg(e), "error");
    }
  },
  renameList: async (listId, title) => {
    const before = getState().lists[listId];
    getState().applyList({ ...before, title });
    try {
      await patch(`/lists/${listId}`, { title });
    } catch (e) {
      getState().applyList(before);
      toast(errMsg(e), "error");
    }
  },
  moveList: async (listId, prevId, nextId) => {
    const s = getState();
    const before = s.lists[listId];
    const ordered = sortedLists(s.lists).filter((l) => l.id !== listId);
    const prev = prevId ? s.lists[prevId].position : null;
    const next = nextId ? s.lists[nextId].position : prevId ? ordered[ordered.findIndex((l) => l.id === prevId) + 1]?.position ?? null : null;
    getState().applyList({ ...before, position: positionBetween(prev, next) });
    try {
      const { list } = await patch<{ list: List }>(`/lists/${listId}`, { prevId, nextId });
      getState().applyList(list);
    } catch (e) {
      getState().applyList(before);
      toast(errMsg(e), "error");
    }
  },
  deleteList: async (listId) => {
    const snapshot = { lists: getState().lists, cards: getState().cards };
    getState().applyListDeleted(listId);
    try {
      await del(`/lists/${listId}`);
    } catch (e) {
      set(snapshot);
      toast(errMsg(e), "error");
    }
  },
  updateBoard: async (changes) => {
    const before = getState().board!;
    set({ board: { ...before, ...changes } });
    try {
      const { board } = await patch<{ board: Board }>(`/boards/${before.id}`, changes);
      set({ board });
    } catch (e) {
      set({ board: before });
      toast(errMsg(e), "error");
    }
  },
}));

export const canEdit = (r: Role) => r !== "VIEWER";
export const isOwner = (r: Role) => r === "OWNER";
