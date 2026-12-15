import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { config } from "../config.js";
import { tokenFromRequest, verifyToken } from "../lib/auth.js";
import { prisma } from "../db.js";
import { publicUserSelect } from "../lib/serialize.js";

/**
 * Real-time design
 * - Every board is a Socket.IO room: `board:<id>`.
 * - Clients change data over REST. After the DB write succeeds the route calls `broadcast()`,
 *   which sends the change to everyone in the room except the tab that made it
 *   (that tab already applied it optimistically). The REST response is the source of truth.
 * - Joining a room requires the same membership check as the REST API.
 * - Presence (who is online on a board, which card they have open) lives in memory here.
 *   For many server instances you would add the Socket.IO Redis adapter.
 */

let io: Server | null = null;

type PresenceUser = { id: string; username: string; name: string; avatarColor: string; cardId: string | null };
// boardId -> userId -> socketIds
const presence = new Map<string, Map<string, Set<string>>>();
// socketId -> { boardId, cardId }
const socketState = new Map<string, { boardId: string | null; cardId: string | null }>();
const userCache = new Map<string, Omit<PresenceUser, "cardId">>();

const room = (boardId: string) => `board:${boardId}`;

export function getIO() {
  return io;
}

export function broadcast(boardId: string, event: string, payload: unknown, exceptSocketId?: string) {
  if (!io) return;
  const target = exceptSocketId ? io.to(room(boardId)).except(exceptSocketId) : io.to(room(boardId));
  target.emit(event, payload);
}

export function presenceList(boardId: string): PresenceUser[] {
  const users = presence.get(boardId);
  if (!users) return [];
  const out: PresenceUser[] = [];
  for (const [userId, sockets] of users) {
    const u = userCache.get(userId);
    if (!u) continue;
    let cardId: string | null = null;
    for (const sid of sockets) cardId = socketState.get(sid)?.cardId ?? cardId;
    out.push({ ...u, cardId });
  }
  return out;
}

function emitPresence(boardId: string) {
  io?.to(room(boardId)).emit("presence:update", { boardId, users: presenceList(boardId) });
}

function leaveBoard(socket: Socket) {
  const st = socketState.get(socket.id);
  if (!st?.boardId) return;
  const boardId = st.boardId;
  socket.leave(room(boardId));
  const users = presence.get(boardId);
  const userId = socket.data.userId as string;
  const set = users?.get(userId);
  set?.delete(socket.id);
  if (set && set.size === 0) users!.delete(userId);
  if (users && users.size === 0) presence.delete(boardId);
  st.boardId = null;
  st.cardId = null;
  emitPresence(boardId);
}

/** Remove a user from a board room right away (used when they are removed from the board). */
export async function kickFromBoard(boardId: string, userId: string) {
  if (!io) return;
  const sockets = await io.in(room(boardId)).fetchSockets();
  for (const s of sockets) {
    if (s.data.userId !== userId) continue;
    const real = io.sockets.sockets.get(s.id);
    if (real) leaveBoard(real);
    s.emit("board:removed", { boardId });
  }
}

export function initRealtime(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: { origin: config.clientOrigins, credentials: true },
  });

  // Auth handshake: same JWT as the REST API (cookie, or `auth.token` for non-browser clients).
  io.use(async (socket, next) => {
    const raw =
      (typeof socket.handshake.auth?.token === "string" && socket.handshake.auth.token) ||
      tokenFromRequest(socket.handshake.headers.cookie, socket.handshake.headers.authorization);
    const payload = raw ? verifyToken(raw) : null;
    if (!payload) return next(new Error("unauthorized"));
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: publicUserSelect });
    if (!user) return next(new Error("unauthorized"));
    socket.data.userId = user.id;
    userCache.set(user.id, user);
    next();
  });

  io.on("connection", (socket) => {
    socketState.set(socket.id, { boardId: null, cardId: null });
    socket.join(`user:${socket.data.userId}`);

    socket.on("board:join", async (boardId: unknown, ack?: (r: unknown) => void) => {
      const reply = typeof ack === "function" ? ack : () => {};
      if (typeof boardId !== "string") return reply({ ok: false, error: "bad_board" });
      const member = await prisma.boardMember.findUnique({
        where: { boardId_userId: { boardId, userId: socket.data.userId } },
      });
      if (!member) return reply({ ok: false, error: "not_found" });
      leaveBoard(socket); // one board per tab
      socket.join(room(boardId));
      socketState.set(socket.id, { boardId, cardId: null });
      if (!presence.has(boardId)) presence.set(boardId, new Map());
      const users = presence.get(boardId)!;
      if (!users.has(socket.data.userId)) users.set(socket.data.userId, new Set());
      users.get(socket.data.userId)!.add(socket.id);
      reply({ ok: true, users: presenceList(boardId) });
      emitPresence(boardId);
    });

    socket.on("board:leave", () => leaveBoard(socket));

    // "Who's looking at this card" indicator.
    socket.on("card:focus", (cardId: unknown) => {
      const st = socketState.get(socket.id);
      if (!st?.boardId) return;
      st.cardId = typeof cardId === "string" && cardId.length < 64 ? cardId : null;
      emitPresence(st.boardId);
    });

    socket.on("disconnect", () => {
      leaveBoard(socket);
      socketState.delete(socket.id);
    });
  });

  return io;
}

export async function closeRealtime() {
  if (io) await io.close();
  io = null;
  presence.clear();
  socketState.clear();
}
