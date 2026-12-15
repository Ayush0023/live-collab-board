import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { requireBoardRole } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { cardInclude, publicUserSelect, serializeCard } from "../lib/serialize.js";
import { STEP } from "../lib/position.js";
import { validate } from "../middleware/validate.js";
import { broadcast } from "../realtime/io.js";

export const boardsRouter = Router();

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color must look like #22cc88");

const CreateBoard = z.object({
  title: z.string().trim().min(1, "Board needs a title").max(80),
  description: z.string().trim().max(500).optional(),
  color: color.optional(),
  template: z.enum(["kanban", "empty"]).default("kanban"),
});

const UpdateBoard = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  color: color.optional(),
  archived: z.boolean().optional(),
});

const DEFAULT_LISTS = ["To do", "In progress", "Review", "Done"];
const DEFAULT_LABELS = [
  { name: "Frontend", color: "#38bdf8" },
  { name: "Backend", color: "#a78bfa" },
  { name: "Bug", color: "#f87171" },
  { name: "Design", color: "#f472b6" },
  { name: "Urgent", color: "#fb923c" },
];

boardsRouter.get("/", async (req, res) => {
  const memberships = await prisma.boardMember.findMany({
    where: { userId: req.userId! },
    include: {
      board: {
        include: {
          _count: { select: { cards: true, members: true } },
          members: { take: 5, include: { user: { select: publicUserSelect } } },
        },
      },
    },
    orderBy: { board: { updatedAt: "desc" } },
  });
  res.json({
    boards: memberships.map(({ board, role }) => ({
      id: board.id,
      title: board.title,
      description: board.description,
      color: board.color,
      archived: board.archived,
      updatedAt: board.updatedAt,
      role,
      cardCount: board._count.cards,
      memberCount: board._count.members,
      members: board.members.map((m) => m.user),
    })),
  });
});

boardsRouter.post("/", validate(CreateBoard), async (req, res) => {
  const body = req.body as z.infer<typeof CreateBoard>;
  const userId = req.userId!;
  const board = await prisma.board.create({
    data: {
      title: body.title,
      description: body.description ?? "",
      color: body.color,
      ownerId: userId,
      members: { create: { userId, role: "OWNER" } },
      lists:
        body.template === "kanban"
          ? { create: DEFAULT_LISTS.map((title, i) => ({ title, position: (i + 1) * STEP })) }
          : undefined,
      labels: { create: DEFAULT_LABELS },
    },
  });
  await logActivity({ boardId: board.id, actorId: userId, type: "board.created", data: { title: board.title } });
  res.status(201).json({ board: { ...board, role: "OWNER" } });
});

/** Full board in one request: everything the board screen needs. */
boardsRouter.get("/:boardId", async (req, res) => {
  const { boardId } = req.params;
  const role = await requireBoardRole(boardId, req.userId!, "view");
  const board = await prisma.board.findUniqueOrThrow({
    where: { id: boardId },
    include: {
      members: { include: { user: { select: publicUserSelect } }, orderBy: { joinedAt: "asc" } },
      lists: { orderBy: { position: "asc" } },
      labels: { orderBy: { name: "asc" } },
      cards: { include: cardInclude, orderBy: { position: "asc" } },
    },
  });
  const { members, lists, labels, cards, ...rest } = board;
  res.json({
    board: rest,
    myRole: role,
    members: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.joinedAt })),
    lists,
    labels,
    cards: cards.map(serializeCard),
  });
});

boardsRouter.patch("/:boardId", validate(UpdateBoard), async (req, res) => {
  const { boardId } = req.params;
  await requireBoardRole(boardId, req.userId!, "manage");
  const board = await prisma.board.update({ where: { id: boardId }, data: req.body });
  broadcast(boardId, "board:updated", board, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "board.updated", data: { fields: Object.keys(req.body) } });
  res.json({ board });
});

boardsRouter.delete("/:boardId", async (req, res) => {
  const { boardId } = req.params;
  await requireBoardRole(boardId, req.userId!, "manage");
  await prisma.board.delete({ where: { id: boardId } });
  broadcast(boardId, "board:deleted", { boardId }, req.socketId);
  res.status(204).end();
});

/** Activity feed, newest first, with cursor paging. */
boardsRouter.get("/:boardId/activity", async (req, res) => {
  const { boardId } = req.params;
  await requireBoardRole(boardId, req.userId!, "view");
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
  const cardId = typeof req.query.cardId === "string" ? req.query.cardId : undefined;
  const items = await prisma.activity.findMany({
    where: { boardId, ...(cardId ? { cardId } : {}) },
    include: { actor: { select: publicUserSelect } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = items.length > limit;
  const page = hasMore ? items.slice(0, limit) : items;
  res.json({ items: page, nextCursor: hasMore ? page.at(-1)!.id : null });
});

/** Server-side search + filters (the UI also filters instantly on the client). */
boardsRouter.get("/:boardId/search", async (req, res) => {
  const { boardId } = req.params;
  await requireBoardRole(boardId, req.userId!, "view");
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const labelId = typeof req.query.labelId === "string" ? req.query.labelId : undefined;
  const assigneeId = typeof req.query.assigneeId === "string" ? req.query.assigneeId : undefined;
  const due = typeof req.query.due === "string" ? req.query.due : undefined;
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * 864e5);

  const where: Prisma.CardWhereInput = { boardId };
  const and: Prisma.CardWhereInput[] = [];
  if (q) and.push({ OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] });
  if (labelId) and.push({ labels: { some: { labelId } } });
  if (assigneeId) and.push({ assignees: { some: { userId: assigneeId } } });
  if (due === "overdue") and.push({ dueDate: { lt: now }, completed: false });
  if (due === "week") and.push({ dueDate: { gte: now, lte: weekAhead } });
  if (due === "none") and.push({ dueDate: null });
  if (and.length) where.AND = and;

  const cards = await prisma.card.findMany({ where, include: cardInclude, orderBy: { updatedAt: "desc" }, take: 100 });
  res.json({ cards: cards.map(serializeCard) });
});
