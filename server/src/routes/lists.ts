import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { boardIdOfList, requireBoardRole } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { computePosition } from "../lib/ordering.js";
import { validate } from "../middleware/validate.js";
import { broadcast } from "../realtime/io.js";

export const listsRouter = Router();

const id = z.string().min(1).max(64);
const CreateList = z.object({ title: z.string().trim().min(1, "List needs a title").max(60) });
const UpdateList = z.object({
  title: z.string().trim().min(1).max(60).optional(),
  // Move: the list that should be on its left / right after the move.
  prevId: id.nullable().optional(),
  nextId: id.nullable().optional(),
});

listsRouter.post("/boards/:boardId/lists", validate(CreateList), async (req, res) => {
  const boardId = req.params.boardId as string;
  await requireBoardRole(boardId, req.userId!, "edit");
  const position = await computePosition("list", boardId, null, null);
  const list = await prisma.list.create({ data: { boardId, title: req.body.title, position } });
  broadcast(boardId, "list:upserted", list, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "list.created", data: { title: list.title } });
  res.status(201).json({ list });
});

listsRouter.patch("/lists/:listId", validate(UpdateList), async (req, res) => {
  const listId = req.params.listId as string;
  const boardId = await boardIdOfList(listId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const body = req.body as z.infer<typeof UpdateList>;
  const moving = body.prevId !== undefined || body.nextId !== undefined;
  const before = await prisma.list.findUniqueOrThrow({ where: { id: listId } });
  const position = moving ? await computePosition("list", boardId, body.prevId, body.nextId, listId) : undefined;
  const list = await prisma.list.update({ where: { id: listId }, data: { title: body.title, position } });
  broadcast(boardId, "list:upserted", list, req.socketId);
  if (body.title && body.title !== before.title) {
    await logActivity({ boardId, actorId: req.userId!, type: "list.renamed", data: { from: before.title, to: list.title } });
  }
  if (moving) await logActivity({ boardId, actorId: req.userId!, type: "list.moved", data: { title: list.title } });
  res.json({ list });
});

listsRouter.delete("/lists/:listId", async (req, res) => {
  const listId = req.params.listId as string;
  const boardId = await boardIdOfList(listId);
  await requireBoardRole(boardId, req.userId!, "edit");
  const list = await prisma.list.delete({ where: { id: listId } }); // cards cascade
  broadcast(boardId, "list:deleted", { id: listId }, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "list.deleted", data: { title: list.title } });
  res.status(204).end();
});
