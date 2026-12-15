import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { boardIdOfCard, boardIdOfList, requireBoardRole } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { computePosition } from "../lib/ordering.js";
import { cardInclude, publicUserSelect, serializeCard } from "../lib/serialize.js";
import { validate } from "../middleware/validate.js";
import { broadcast } from "../realtime/io.js";

export const cardsRouter = Router();

const id = z.string().min(1).max(64);

const CreateCard = z.object({
  title: z.string().trim().min(1, "Card needs a title").max(200),
  description: z.string().max(5000).optional(),
  prevId: id.nullable().optional(),
  nextId: id.nullable().optional(),
});

const UpdateCard = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(5000).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  completed: z.boolean().optional(),
  labelIds: z.array(id).max(20).optional(),
  assigneeIds: z.array(id).max(20).optional(),
  /** Optional optimistic-concurrency check: send the version you edited; 409 if someone saved first. */
  version: z.number().int().optional(),
});

const MoveCard = z.object({
  listId: id,
  prevId: id.nullable().optional(),
  nextId: id.nullable().optional(),
});

const CommentBody = z.object({ body: z.string().trim().min(1, "Comment can't be empty").max(2000) });

const loadCard = async (cardId: string) =>
  serializeCard(await prisma.card.findUniqueOrThrow({ where: { id: cardId }, include: cardInclude }));

cardsRouter.post("/lists/:listId/cards", validate(CreateCard), async (req, res) => {
  const listId = req.params.listId as string;
  const boardId = await boardIdOfList(listId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const body = req.body as z.infer<typeof CreateCard>;
  const position = await computePosition("card", listId, body.prevId, body.nextId);
  const created = await prisma.card.create({
    data: { boardId, listId, title: body.title, description: body.description ?? "", position, createdById: req.userId! },
    include: cardInclude,
  });
  const card = serializeCard(created);
  broadcast(boardId, "card:upserted", card, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, cardId: card.id, type: "card.created", data: { title: card.title } });
  res.status(201).json({ card });
});

cardsRouter.get("/cards/:cardId", async (req, res) => {
  const cardId = req.params.cardId as string;
  const boardId = await boardIdOfCard(cardId);
  await requireBoardRole(boardId, req.userId!, "view");
  const [card, comments] = await Promise.all([
    loadCard(cardId),
    prisma.comment.findMany({
      where: { cardId },
      include: { author: { select: publicUserSelect } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  res.json({ card, comments });
});

cardsRouter.patch("/cards/:cardId", validate(UpdateCard), async (req, res) => {
  const cardId = req.params.cardId as string;
  const boardId = await boardIdOfCard(cardId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const body = req.body as z.infer<typeof UpdateCard>;
  const current = await prisma.card.findUniqueOrThrow({ where: { id: cardId } });
  if (body.version !== undefined && body.version !== current.version) {
    throw conflict("Someone else changed this card just now. Your view has been refreshed.");
  }

  // Labels must belong to this board; assignees must be members of it.
  if (body.labelIds) {
    const n = await prisma.label.count({ where: { boardId, id: { in: body.labelIds } } });
    if (n !== new Set(body.labelIds).size) throw badRequest("Unknown label");
  }
  if (body.assigneeIds) {
    const n = await prisma.boardMember.count({ where: { boardId, userId: { in: body.assigneeIds } } });
    if (n !== new Set(body.assigneeIds).size) throw badRequest("Assignees must be board members");
  }

  await prisma.$transaction(async (tx) => {
    await tx.card.update({
      where: { id: cardId },
      data: {
        title: body.title,
        description: body.description,
        dueDate: body.dueDate,
        completed: body.completed,
        version: { increment: 1 },
      },
    });
    if (body.labelIds) {
      await tx.cardLabel.deleteMany({ where: { cardId } });
      await tx.cardLabel.createMany({ data: [...new Set(body.labelIds)].map((labelId) => ({ cardId, labelId })) });
    }
    if (body.assigneeIds) {
      await tx.cardAssignee.deleteMany({ where: { cardId } });
      await tx.cardAssignee.createMany({ data: [...new Set(body.assigneeIds)].map((userId) => ({ cardId, userId })) });
    }
  });

  const card = await loadCard(cardId);
  broadcast(boardId, "card:upserted", card, req.socketId);

  const changed = (Object.keys(body) as (keyof typeof body)[]).filter((k) => k !== "version");
  if (body.completed !== undefined && body.completed !== current.completed) {
    await logActivity({ boardId, actorId: req.userId!, cardId, type: body.completed ? "card.completed" : "card.reopened", data: { title: card.title } });
  }
  const other = changed.filter((k) => k !== "completed");
  if (other.length) {
    await logActivity({ boardId, actorId: req.userId!, cardId, type: "card.updated", data: { title: card.title, fields: other } });
  }
  res.json({ card });
});

cardsRouter.post("/cards/:cardId/move", validate(MoveCard), async (req, res) => {
  const cardId = req.params.cardId as string;
  const boardId = await boardIdOfCard(cardId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const body = req.body as z.infer<typeof MoveCard>;
  if ((await boardIdOfList(body.listId)) !== boardId) throw badRequest("Can't move a card to another board");
  const before = await prisma.card.findUniqueOrThrow({ where: { id: cardId }, include: { list: { select: { title: true } } } });
  const position = await computePosition("card", body.listId, body.prevId, body.nextId, cardId);
  await prisma.card.update({ where: { id: cardId }, data: { listId: body.listId, position, version: { increment: 1 } } });
  const card = await loadCard(cardId);
  broadcast(boardId, "card:moved", card, req.socketId);
  if (before.listId !== body.listId) {
    const to = await prisma.list.findUniqueOrThrow({ where: { id: body.listId }, select: { title: true } });
    await logActivity({
      boardId, actorId: req.userId!, cardId, type: "card.moved",
      data: { title: card.title, from: before.list.title, to: to.title },
    });
  }
  res.json({ card });
});

cardsRouter.delete("/cards/:cardId", async (req, res) => {
  const cardId = req.params.cardId as string;
  const boardId = await boardIdOfCard(cardId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const card = await prisma.card.delete({ where: { id: cardId } });
  broadcast(boardId, "card:deleted", { id: cardId, listId: card.listId }, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "card.deleted", data: { title: card.title } });
  res.status(204).end();
});

/* ---------------- Comments ---------------- */

cardsRouter.post("/cards/:cardId/comments", validate(CommentBody), async (req, res) => {
  const cardId = req.params.cardId as string;
  const boardId = await boardIdOfCard(cardId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const comment = await prisma.comment.create({
    data: { cardId, authorId: req.userId!, body: req.body.body },
    include: { author: { select: publicUserSelect } },
  });
  broadcast(boardId, "comment:upserted", comment, req.socketId);
  broadcast(boardId, "card:upserted", await loadCard(cardId), req.socketId); // new comment count
  const card = await prisma.card.findUniqueOrThrow({ where: { id: cardId }, select: { title: true } });
  await logActivity({ boardId, actorId: req.userId!, cardId, type: "comment.added", data: { title: card.title, preview: comment.body.slice(0, 80) } });
  res.status(201).json({ comment });
});

async function ownComment(commentId: string, userId: string, allowOwner: boolean) {
  const c = await prisma.comment.findUnique({ where: { id: commentId }, include: { card: { select: { boardId: true } } } });
  if (!c) throw notFound("Comment");
  const role = await requireBoardRole(c.card.boardId, userId, "view");
  if (c.authorId !== userId && !(allowOwner && role === "OWNER")) throw forbidden("You can only change your own comments");
  return c;
}

cardsRouter.patch("/comments/:commentId", validate(CommentBody), async (req, res) => {
  const c = await ownComment(req.params.commentId as string, req.userId!, false);
  const comment = await prisma.comment.update({
    where: { id: c.id },
    data: { body: req.body.body },
    include: { author: { select: publicUserSelect } },
  });
  broadcast(c.card.boardId, "comment:upserted", comment, req.socketId);
  res.json({ comment });
});

cardsRouter.delete("/comments/:commentId", async (req, res) => {
  const c = await ownComment(req.params.commentId as string, req.userId!, true);
  await prisma.comment.delete({ where: { id: c.id } });
  broadcast(c.card.boardId, "comment:deleted", { id: c.id, cardId: c.cardId }, req.socketId);
  broadcast(c.card.boardId, "card:upserted", await loadCard(c.cardId), req.socketId);
  res.status(204).end();
});
