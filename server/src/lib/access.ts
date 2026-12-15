import type { Role } from "@prisma/client";
import { prisma } from "../db.js";
import { forbidden, notFound } from "./errors.js";

/** What each role can do. Owner > Member > Viewer. */
const RANK: Record<Role, number> = { VIEWER: 0, MEMBER: 1, OWNER: 2 };
export type Need = "view" | "edit" | "manage";
const NEEDS: Record<Need, Role> = { view: "VIEWER", edit: "MEMBER", manage: "OWNER" };

export const canDo = (role: Role, need: Need) => RANK[role] >= RANK[NEEDS[need]];

/** Throws 404 if the user isn't on the board (don't leak that it exists), 403 if their role is too low. */
export async function requireBoardRole(boardId: string, userId: string, need: Need) {
  const m = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (!m) throw notFound("Board");
  if (!canDo(m.role, need)) {
    throw forbidden(need === "manage" ? "Only the board owner can do that" : "Viewers can't change this board");
  }
  return m.role;
}

export async function boardIdOfList(listId: string) {
  const l = await prisma.list.findUnique({ where: { id: listId }, select: { boardId: true } });
  if (!l) throw notFound("List");
  return l.boardId;
}

export async function boardIdOfCard(cardId: string) {
  const c = await prisma.card.findUnique({ where: { id: cardId }, select: { boardId: true } });
  if (!c) throw notFound("Card");
  return c.boardId;
}
