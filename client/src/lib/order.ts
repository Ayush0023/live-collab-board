import type { Card, List } from "./types";

export const STEP = 1024;

/** Same maths as the server: midpoint between neighbours. */
export function positionBetween(before: number | null, after: number | null) {
  if (before === null && after === null) return STEP;
  if (before === null) return after! / 2;
  if (after === null) return before + STEP;
  return (before + after) / 2;
}

export const byPosition = <T extends { position: number; id: string }>(a: T, b: T) =>
  a.position - b.position || (a.id < b.id ? -1 : 1);

export function cardsInList(cards: Record<string, Card>, listId: string) {
  return Object.values(cards).filter((c) => c.listId === listId).sort(byPosition);
}

export function sortedLists(lists: Record<string, List>) {
  return Object.values(lists).sort(byPosition);
}

/** Given the final order of ids in a column and the moved id, returns its neighbours. */
export function neighbours(ids: string[], movedId: string) {
  const i = ids.indexOf(movedId);
  return { prevId: i > 0 ? ids[i - 1] : null, nextId: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null };
}

/** Moves `id` inside/between columns: returns new column map (pure, for drag previews). */
export function moveInColumns(cols: Record<string, string[]>, id: string, toCol: string, toIndex: number) {
  const next: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(cols)) next[k] = v.filter((x) => x !== id);
  const target = [...(next[toCol] ?? [])];
  target.splice(Math.max(0, Math.min(toIndex, target.length)), 0, id);
  next[toCol] = target;
  return next;
}
