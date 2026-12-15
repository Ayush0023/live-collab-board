import { prisma } from "../db.js";
import { badRequest } from "./errors.js";
import { STEP, needsRebalance, positionBetween } from "./position.js";

type Kind = "list" | "card";

async function getPositions(kind: Kind, containerId: string) {
  if (kind === "list") {
    return prisma.list.findMany({ where: { boardId: containerId }, select: { id: true, position: true }, orderBy: { position: "asc" } });
  }
  return prisma.card.findMany({ where: { listId: containerId }, select: { id: true, position: true }, orderBy: { position: "asc" } });
}

async function renumber(kind: Kind, containerId: string) {
  const rows = await getPositions(kind, containerId);
  await prisma.$transaction(
    rows.map((r, i) =>
      kind === "list"
        ? prisma.list.update({ where: { id: r.id }, data: { position: (i + 1) * STEP } })
        : prisma.card.update({ where: { id: r.id }, data: { position: (i + 1) * STEP } }),
    ),
  );
}

/**
 * Works out the position for an item placed between `prevId` (the item above it) and `nextId`
 * (the item below it) inside one board (lists) or one list (cards). Both null = put it at the end.
 * `selfId` is ignored as a neighbour so moving an item next to itself is safe.
 */
export async function computePosition(
  kind: Kind,
  containerId: string,
  prevId: string | null | undefined,
  nextId: string | null | undefined,
  selfId?: string,
): Promise<number> {
  let rows = (await getPositions(kind, containerId)).filter((r) => r.id !== selfId);
  const find = (id: string) => {
    const r = rows.find((x) => x.id === id);
    if (!r) throw badRequest(`Neighbour ${kind} is not in this ${kind === "list" ? "board" : "list"}`);
    return r.position;
  };

  const resolve = () => {
    let before: number | null = null;
    let after: number | null = null;
    if (prevId) {
      before = find(prevId);
      const idx = rows.findIndex((r) => r.id === prevId);
      after = nextId ? find(nextId) : rows[idx + 1]?.position ?? null;
    } else if (nextId) {
      after = find(nextId);
      const idx = rows.findIndex((r) => r.id === nextId);
      before = rows[idx - 1]?.position ?? null;
    } else {
      before = rows.at(-1)?.position ?? null;
    }
    if (before !== null && after !== null && before >= after) throw badRequest("prevId must come before nextId");
    return { before, after };
  };

  let { before, after } = resolve();
  if (needsRebalance(before, after)) {
    await renumber(kind, containerId);
    rows = (await getPositions(kind, containerId)).filter((r) => r.id !== selfId);
    ({ before, after } = resolve());
  }
  return positionBetween(before, after);
}
