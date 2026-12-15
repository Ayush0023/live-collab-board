import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { broadcast } from "../realtime/io.js";
import { publicUserSelect } from "./serialize.js";

export type ActivityType =
  | "board.created" | "board.updated"
  | "list.created" | "list.renamed" | "list.moved" | "list.deleted"
  | "card.created" | "card.updated" | "card.moved" | "card.deleted" | "card.completed" | "card.reopened"
  | "comment.added"
  | "member.joined" | "member.role_changed" | "member.removed" | "member.left";

export async function logActivity(opts: {
  boardId: string;
  actorId: string;
  type: ActivityType;
  cardId?: string | null;
  data?: Prisma.InputJsonValue;
}) {
  const a = await prisma.activity.create({
    data: {
      boardId: opts.boardId,
      actorId: opts.actorId,
      type: opts.type,
      cardId: opts.cardId ?? null,
      data: opts.data ?? {},
    },
    include: { actor: { select: publicUserSelect } },
  });
  // Activity goes to everyone, including the person who did it (their feed needs it too).
  broadcast(opts.boardId, "activity:new", a);
  return a;
}
