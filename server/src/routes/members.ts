import { Router, type Request } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../db.js";
import { requireBoardRole } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { badRequest, conflict, forbidden, HttpError, notFound } from "../lib/errors.js";
import { publicUserSelect } from "../lib/serialize.js";
import { validate } from "../middleware/validate.js";
import { broadcast, kickFromBoard } from "../realtime/io.js";

/** Mounted at /api/boards/:boardId (members, labels, invites of one board). */
export const boardExtrasRouter = Router({ mergeParams: true });
/** Mounted at /api (things addressed by their own id). */
export const extrasRouter = Router();

const bid = (req: Request) => (req.params as Record<string, string>).boardId;

const memberRole = z.enum(["MEMBER", "VIEWER"]); // OWNER is only set when the board is created

/* ---------------- Members ---------------- */

const AddMember = z.object({ username: z.string().trim().toLowerCase().min(1), role: memberRole.default("MEMBER") });

boardExtrasRouter.get("/members", async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "view");
  const members = await prisma.boardMember.findMany({
    where: { boardId },
    include: { user: { select: publicUserSelect } },
    orderBy: { joinedAt: "asc" },
  });
  res.json({ members: members.map((m) => ({ ...m.user, role: m.role, joinedAt: m.joinedAt })) });
});

boardExtrasRouter.post("/members", validate(AddMember), async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "manage");
  const { username, role } = req.body as z.infer<typeof AddMember>;
  const user = await prisma.user.findUnique({ where: { username }, select: publicUserSelect });
  if (!user) throw notFound("User");
  const exists = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId, userId: user.id } } });
  if (exists) throw conflict(`${user.name} is already on this board`);
  const m = await prisma.boardMember.create({ data: { boardId, userId: user.id, role } });
  const member = { ...user, role: m.role, joinedAt: m.joinedAt };
  broadcast(boardId, "member:added", member, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "member.joined", data: { userId: user.id, name: user.name, role } });
  res.status(201).json({ member });
});

boardExtrasRouter.patch("/members/:userId", validate(z.object({ role: memberRole })), async (req, res) => {
  const boardId = bid(req);
  const userId = req.params.userId as string;
  await requireBoardRole(boardId, req.userId!, "manage");
  const target = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (!target) throw notFound("Member");
  if (target.role === "OWNER") throw forbidden("The owner's role can't be changed");
  const m = await prisma.boardMember.update({
    where: { boardId_userId: { boardId, userId } },
    data: { role: req.body.role },
    include: { user: { select: publicUserSelect } },
  });
  const member = { ...m.user, role: m.role, joinedAt: m.joinedAt };
  broadcast(boardId, "member:updated", member, req.socketId);
  await logActivity({ boardId, actorId: req.userId!, type: "member.role_changed", data: { userId, name: m.user.name, role: m.role } });
  res.json({ member });
});

/** Owner removes someone, or a member leaves (userId = "me" or their own id). */
boardExtrasRouter.delete("/members/:userId", async (req, res) => {
  const boardId = bid(req);
  const me = req.userId!;
  const userId = req.params.userId === "me" ? me : (req.params.userId as string);
  const leaving = userId === me;
  await requireBoardRole(boardId, me, leaving ? "view" : "manage");
  const target = await prisma.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId } },
    include: { user: { select: publicUserSelect } },
  });
  if (!target) throw notFound("Member");
  if (target.role === "OWNER") throw forbidden(leaving ? "The owner can't leave. Delete the board instead." : "The owner can't be removed");
  await prisma.$transaction([
    prisma.cardAssignee.deleteMany({ where: { userId, card: { boardId } } }),
    prisma.boardMember.delete({ where: { boardId_userId: { boardId, userId } } }),
  ]);
  broadcast(boardId, "member:removed", { userId }, req.socketId);
  await kickFromBoard(boardId, userId);
  await logActivity({
    boardId,
    actorId: me,
    type: leaving ? "member.left" : "member.removed",
    data: { userId, name: target.user.name },
  });
  res.status(204).end();
});

/* ---------------- Labels ---------------- */

const LabelBody = z.object({
  name: z.string().trim().min(1, "Label needs a name").max(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

boardExtrasRouter.post("/labels", validate(LabelBody), async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "edit");
  const label = await prisma.label.create({ data: { boardId, ...req.body } });
  broadcast(boardId, "label:upserted", label, req.socketId);
  res.status(201).json({ label });
});

extrasRouter.patch("/labels/:labelId", validate(LabelBody.partial()), async (req, res) => {
  const existing = await prisma.label.findUnique({ where: { id: req.params.labelId as string } });
  if (!existing) throw notFound("Label");
  await requireBoardRole(existing.boardId, req.userId!, "edit");
  const label = await prisma.label.update({ where: { id: existing.id }, data: req.body });
  broadcast(label.boardId, "label:upserted", label, req.socketId);
  res.json({ label });
});

extrasRouter.delete("/labels/:labelId", async (req, res) => {
  const existing = await prisma.label.findUnique({ where: { id: req.params.labelId as string } });
  if (!existing) throw notFound("Label");
  await requireBoardRole(existing.boardId, req.userId!, "edit");
  await prisma.label.delete({ where: { id: existing.id } });
  broadcast(existing.boardId, "label:deleted", { id: existing.id }, req.socketId);
  res.status(204).end();
});

/* ---------------- Invite links ---------------- */

const CreateInvite = z.object({
  role: memberRole.default("MEMBER"),
  maxUses: z.number().int().min(1).max(1000).optional(),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

boardExtrasRouter.post("/invites", validate(CreateInvite), async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "manage");
  const body = req.body as z.infer<typeof CreateInvite>;
  const invite = await prisma.invite.create({
    data: {
      boardId,
      role: body.role,
      maxUses: body.maxUses,
      expiresAt: new Date(Date.now() + body.expiresInDays * 864e5),
      token: randomBytes(18).toString("base64url"), // unguessable
      createdById: req.userId!,
    },
  });
  res.status(201).json({ invite });
});

boardExtrasRouter.get("/invites", async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "manage");
  const invites = await prisma.invite.findMany({
    where: { boardId, revoked: false },
    orderBy: { createdAt: "desc" },
  });
  res.json({ invites });
});

boardExtrasRouter.delete("/invites/:inviteId", async (req, res) => {
  const boardId = bid(req);
  await requireBoardRole(boardId, req.userId!, "manage");
  const r = await prisma.invite.updateMany({ where: { id: req.params.inviteId as string, boardId }, data: { revoked: true } });
  if (r.count === 0) throw notFound("Invite");
  res.status(204).end();
});

async function usableInvite(token: string) {
  const invite = await prisma.invite.findUnique({
    where: { token },
    include: {
      board: { select: { id: true, title: true, color: true, _count: { select: { members: true } } } },
      createdBy: { select: publicUserSelect },
    },
  });
  if (!invite || invite.revoked) throw notFound("Invite");
  if (invite.expiresAt && invite.expiresAt < new Date()) throw new HttpError(410, "This invite link has expired", "expired");
  if (invite.maxUses && invite.uses >= invite.maxUses) throw new HttpError(410, "This invite link has been used up", "used_up");
  return invite;
}

/** Preview for the "You're invited" screen. */
extrasRouter.get("/invites/:token", async (req, res) => {
  const inv = await usableInvite(req.params.token as string);
  res.json({
    invite: {
      role: inv.role,
      board: { id: inv.board.id, title: inv.board.title, color: inv.board.color, memberCount: inv.board._count.members },
      invitedBy: inv.createdBy,
    },
  });
});

extrasRouter.post("/invites/:token/accept", async (req, res) => {
  const inv = await usableInvite(req.params.token as string);
  const userId = req.userId!;
  const boardId = inv.boardId;
  const existing = await prisma.boardMember.findUnique({ where: { boardId_userId: { boardId, userId } } });
  if (existing) return res.json({ boardId, alreadyMember: true });
  // Count the use and add the member atomically; the conditional update stops two people
  // squeezing in past maxUses at the same moment.
  await prisma.$transaction(async (tx) => {
    const r = await tx.invite.updateMany({
      where: { id: inv.id, ...(inv.maxUses ? { uses: { lt: inv.maxUses } } : {}) },
      data: { uses: { increment: 1 } },
    });
    if (r.count === 0) throw badRequest("This invite link has been used up");
    await tx.boardMember.create({ data: { boardId, userId, role: inv.role } });
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicUserSelect });
  broadcast(boardId, "member:added", { ...user, role: inv.role, joinedAt: new Date() });
  await logActivity({ boardId, actorId: userId, type: "member.joined", data: { userId, name: user.name, role: inv.role, via: "invite" } });
  res.status(201).json({ boardId, alreadyMember: false });
});
