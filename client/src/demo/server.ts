/**
 * Preview-only backend that runs inside the browser.
 * Used by `npm run build:demo`: the real API and socket modules are swapped for ./api.ts and ./socket.ts,
 * which call into this file. It mirrors the Express routes closely enough for the UI to behave the same,
 * and adds a few simulated teammates so the real-time parts can be seen without a second browser.
 * Nothing here ships in the normal build.
 */
import type { Activity, Board, Card, Comment, Invite, Label, List, Member, PresenceUser, Role, User } from "../lib/types";

export class DemoError {
  constructor(public status: number, public message: string, public code?: string) {}
}

const STEP = 1024;
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const now = () => new Date().toISOString();
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

/* ---------------- data ---------------- */

interface DbUser extends User { email: string; password: string }
interface DbBoard extends Board {}
interface DbMember { boardId: string; userId: string; role: Role; joinedAt: string }
interface DbInvite extends Invite { boardId: string; revoked: boolean; createdById: string }

const db = {
  users: [] as DbUser[],
  boards: [] as DbBoard[],
  members: [] as DbMember[],
  lists: [] as List[],
  cards: [] as Card[],
  labels: [] as Label[],
  comments: [] as Omit<Comment, "author">[],
  activity: [] as Omit<Activity, "actor">[],
  invites: [] as DbInvite[],
};

function seed() {
  const U = [
    ["demo", "Demo User", "#2ee6a6"],
    ["aarav", "Aarav Sharma", "#38bdf8"],
    ["neha", "Neha Mehta", "#a78bfa"],
    ["priya", "Priya Joshi", "#f472b6"],
    ["sam", "Sameer Verma", "#fb923c"],
  ];
  for (const [username, name, avatarColor] of U) {
    db.users.push({ id: `u_${username}`, username, name, avatarColor, email: `${username}@example.com`, password: "demo1234" });
  }
  const b1 = mkBoard("Product launch", "Everything we need to ship v1 of the app by month end.", "#2ee6a6", "u_demo", ago(60 * 24 * 3));
  for (const [u, r] of [["aarav", "MEMBER"], ["neha", "MEMBER"], ["priya", "MEMBER"], ["sam", "VIEWER"]] as const) {
    db.members.push({ boardId: b1.id, userId: `u_${u}`, role: r, joinedAt: ago(60 * 24 * 3) });
  }
  const L: Record<string, string> = {};
  for (const [n, c] of [["Frontend", "#38bdf8"], ["Backend", "#a78bfa"], ["Bug", "#f87171"], ["Design", "#f472b6"], ["Urgent", "#fb923c"], ["Docs", "#2dd4bf"]]) {
    const l = { id: uid("lb"), boardId: b1.id, name: n, color: c };
    db.labels.push(l);
    L[n] = l.id;
  }
  type C = { t: string; d?: string; due?: number; done?: boolean; labels?: string[]; who?: string[]; comments?: [string, string, number][] };
  const lists: [string, C[]][] = [
    ["To do", [
      { t: "Login page with remember me", due: 3, labels: ["Frontend"], who: ["demo"], d: "Email or username login, show password toggle, friendly errors." },
      { t: "Write API docs for boards", due: 5, labels: ["Docs"], who: ["neha"] },
      { t: "Invite link with expiry", due: 1, labels: ["Backend", "Urgent"], who: ["aarav", "demo"], comments: [["aarav", "Tokens should be random, not the board id.", 300], ["demo", "Agreed, 7 day default expiry.", 280]] },
      { t: "Empty state illustrations", labels: ["Design"], who: ["priya"] },
    ]],
    ["In progress", [
      { t: "Real-time card sync with Socket.IO", due: 2, labels: ["Backend"], who: ["aarav"], d: "Broadcast after DB write, skip the sender's own socket.", comments: [["neha", "Frontend side is hooked up, testing with two tabs.", 90]] },
      { t: "Dark mode polish", due: 4, labels: ["Design", "Frontend"], who: ["priya", "demo"] },
      { t: "Activity log pagination", labels: ["Backend"], who: ["neha"] },
    ]],
    ["Review", [{ t: "Fix drag jitter on Safari", due: -1, labels: ["Bug"], who: ["priya"], comments: [["priya", "Happens only with trackpad, PR is up.", 40]] }]],
    ["Done", [
      { t: "Database schema with Prisma", due: -4, done: true, labels: ["Backend"], who: ["aarav"] },
      { t: "Landing page hero", due: -6, done: true, labels: ["Design"], who: ["priya"] },
      { t: "Password hashing with bcrypt", due: -5, done: true, labels: ["Backend"], who: ["demo"] },
    ]],
  ];
  let minutes = 60 * 24 * 2;
  lists.forEach(([title, cards], i) => {
    const list = { id: uid("ls"), boardId: b1.id, title, position: (i + 1) * STEP };
    db.lists.push(list);
    cards.forEach((c, j) => {
      const card = mkCard(b1.id, list.id, c.t, (j + 1) * STEP, "u_demo", ago((minutes -= 37)));
      Object.assign(card, {
        description: c.d ?? "",
        dueDate: c.due === undefined ? null : day(c.due),
        completed: !!c.done,
        labelIds: (c.labels ?? []).map((n) => L[n]),
        assigneeIds: (c.who ?? []).map((n) => `u_${n}`),
      });
      for (const [who, body, m] of c.comments ?? []) {
        db.comments.push({ id: uid("cm"), cardId: card.id, authorId: `u_${who}`, body, createdAt: ago(m), updatedAt: ago(m) });
      }
      card.commentCount = (c.comments ?? []).length;
      db.activity.push({ id: uid("ac"), boardId: b1.id, cardId: card.id, type: "card.created", data: { title: c.t }, createdAt: card.createdAt, actorId: "u_demo" } as never);
    });
  });
  db.activity.push({ id: uid("ac"), boardId: b1.id, cardId: null, type: "card.moved", data: { title: "Real-time card sync with Socket.IO", from: "To do", to: "In progress" }, createdAt: ago(120), actorId: "u_aarav" } as never);

  const b2 = mkBoard("College fest", "Tech fest planning: events, sponsors, volunteers.", "#fb923c", "u_aarav", ago(60 * 24 * 6));
  db.members.push({ boardId: b2.id, userId: "u_demo", role: "MEMBER", joinedAt: ago(60 * 24 * 5) });
  db.labels.push({ id: uid("lb"), boardId: b2.id, name: "Sponsors", color: "#facc15" }, { id: uid("lb"), boardId: b2.id, name: "Events", color: "#38bdf8" });
  ["Ideas", "Doing", "Done"].forEach((t, i) => {
    const list = { id: uid("ls"), boardId: b2.id, title: t, position: (i + 1) * STEP };
    db.lists.push(list);
    if (i === 0) ["Hackathon theme", "Sponsor deck", "Volunteer sign-up form"].forEach((ct, j) => mkCard(b2.id, list.id, ct, (j + 1) * STEP, "u_aarav", ago(60 * 24 * 4)));
  });
}

function mkBoard(title: string, description: string, color: string, ownerId: string, at = now()) {
  const b: DbBoard = { id: uid("bd"), title, description, color, ownerId, archived: false, createdAt: at, updatedAt: at };
  db.boards.push(b);
  db.members.push({ boardId: b.id, userId: ownerId, role: "OWNER", joinedAt: at });
  return b;
}
function mkCard(boardId: string, listId: string, title: string, position: number, by: string, at = now()) {
  const c: Card = {
    id: uid("cd"), boardId, listId, title, description: "", position, dueDate: null, completed: false, version: 1,
    createdById: by, createdAt: at, updatedAt: at, labelIds: [], assigneeIds: [], commentCount: 0,
  };
  db.cards.push(c);
  return c;
}

seed();

/* ---------------- realtime bus ---------------- */

type Listener = (event: string, payload: unknown) => void;
const sockets = new Map<string, { userId: string; boardId: string | null; focus: string | null; listener: Listener }>();
const botPresence = new Map<string, Map<string, string | null>>(); // boardId -> userId -> focused card

export function registerSocket(id: string, userId: string, listener: Listener) {
  sockets.set(id, { userId, boardId: null, focus: null, listener });
}
export function unregisterSocket(id: string) {
  const s = sockets.get(id);
  sockets.delete(id);
  if (s?.boardId) pushPresence(s.boardId);
}
function broadcast(boardId: string, event: string, payload: unknown, except?: string | null) {
  for (const [id, s] of sockets) if (s.boardId === boardId && id !== except) setTimeout(() => s.listener(event, structuredClone(payload)), 30);
}
function presenceList(boardId: string): PresenceUser[] {
  const out = new Map<string, PresenceUser>();
  for (const s of sockets.values()) if (s.boardId === boardId) out.set(s.userId, { ...pub(s.userId), cardId: s.focus });
  for (const [u, focus] of botPresence.get(boardId) ?? []) out.set(u, { ...pub(u), cardId: focus });
  return [...out.values()];
}
function pushPresence(boardId: string) {
  broadcast(boardId, "presence:update", { boardId, users: presenceList(boardId) });
}
export function socketJoin(id: string, boardId: string) {
  const s = sockets.get(id);
  if (!s || !roleOf(boardId, s.userId)) return { ok: false, error: "not_found" };
  const prev = s.boardId;
  s.boardId = boardId;
  s.focus = null;
  if (prev && prev !== boardId) pushPresence(prev);
  pushPresence(boardId);
  startBots(boardId, s.userId);
  return { ok: true, users: presenceList(boardId) };
}
export function socketLeave(id: string) {
  const s = sockets.get(id);
  if (!s?.boardId) return;
  const b = s.boardId;
  s.boardId = null;
  pushPresence(b);
}
export function socketFocus(id: string, cardId: string | null) {
  const s = sockets.get(id);
  if (!s?.boardId) return;
  s.focus = cardId;
  pushPresence(s.boardId);
}

/* ---------------- helpers ---------------- */

const fail = (status: number, message: string, code?: string): never => {
  throw new DemoError(status, message, code);
};
const pub = (id: string): User => {
  const u = db.users.find((x) => x.id === id)!;
  return { id: u.id, username: u.username, name: u.name, avatarColor: u.avatarColor };
};
const roleOf = (boardId: string, userId: string) => db.members.find((m) => m.boardId === boardId && m.userId === userId)?.role;
const RANK: Record<Role, number> = { VIEWER: 0, MEMBER: 1, OWNER: 2 };
function need(boardId: string, userId: string, level: "view" | "edit" | "manage") {
  const r = roleOf(boardId, userId);
  if (!r || !db.boards.some((b) => b.id === boardId)) fail(404, "Board not found");
  const min = level === "view" ? 0 : level === "edit" ? 1 : 2;
  if (RANK[r!] < min) fail(403, level === "edit" ? "Viewers can't change this board" : "Only the board owner can do that");
  return r!;
}
const memberOut = (m: DbMember): Member => ({ ...pub(m.userId), role: m.role, joinedAt: m.joinedAt });
const activityOut = (a: Omit<Activity, "actor"> & { actorId?: string }): Activity => ({ ...a, actor: pub((a as { actorId: string }).actorId) });
function log(boardId: string, actorId: string, type: string, data: Record<string, unknown>, cardId: string | null = null) {
  const a = { id: uid("ac"), boardId, cardId, type, data, createdAt: now(), actorId };
  db.activity.push(a as never);
  broadcast(boardId, "activity:new", activityOut(a));
}
function position(items: { id: string; position: number }[], prevId?: string | null, nextId?: string | null) {
  const prev = prevId ? items.find((x) => x.id === prevId)?.position ?? null : null;
  const next = nextId ? items.find((x) => x.id === nextId)?.position ?? null : null;
  if (prev === null && next === null) return (items.reduce((m, x) => Math.max(m, x.position), 0) || 0) + STEP;
  if (prev === null) return next! / 2;
  if (next === null) return prev + STEP;
  return (prev + next) / 2;
}
const sortPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/* ---------------- routes ---------------- */

let sessionUser: string | null = null;
type Ctx = { body: any; query: URLSearchParams; socketId?: string | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Handler = (p: Record<string, string>, ctx: Ctx, me: string) => unknown;
const routes: [string, RegExp, string[], Handler, boolean][] = [];
function route(method: string, pattern: string, h: Handler, open = false) {
  const keys: string[] = [];
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push([method, re, keys, h, open]);
}

export async function handle(method: string, path: string, body: unknown, socketId?: string | null) {
  const [p, qs] = path.split("?");
  for (const [m, re, keys, h, open] of routes) {
    if (m !== method) continue;
    const match = p.match(re);
    if (!match) continue;
    if (!open && !sessionUser) fail(401, "Please log in");
    const params = Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(match[i + 1])]));
    return structuredClone(await h(params, { body: body ?? {}, query: new URLSearchParams(qs), socketId }, sessionUser!));
  }
  return fail(404, "Not found");
}
export const currentUserId = () => sessionUser;

// auth
route("GET", "/auth/me", (_p, _c, me) => ({ user: { ...pub(me), email: db.users.find((u) => u.id === me)!.email } }));
route("POST", "/auth/login", (_p, { body }) => {
  const id = String(body.identifier ?? "").trim().toLowerCase();
  const u = db.users.find((x) => x.username === id || x.email === id);
  if (!u || u.password !== body.password) fail(401, "Wrong username or password");
  sessionUser = u!.id;
  return { user: pub(u!.id) };
}, true);
route("POST", "/auth/register", (_p, { body }) => {
  const username = String(body.username).trim().toLowerCase();
  if (db.users.some((u) => u.username === username)) fail(409, "That username is taken");
  if (db.users.some((u) => u.email === String(body.email).toLowerCase())) fail(409, "That email is already registered");
  const colors = ["#2ee6a6", "#38bdf8", "#a78bfa", "#f472b6", "#fb923c", "#facc15"];
  const u: DbUser = { id: uid("u"), username, name: String(body.name).trim(), email: String(body.email).toLowerCase(), password: body.password, avatarColor: colors[db.users.length % colors.length] };
  db.users.push(u);
  sessionUser = u.id;
  return { user: pub(u.id) };
}, true);
route("POST", "/auth/logout", () => {
  sessionUser = null;
  return {};
}, true);

// boards
route("GET", "/boards", (_p, _c, me) => ({
  boards: db.members.filter((m) => m.userId === me).map((m) => {
    const b = db.boards.find((x) => x.id === m.boardId)!;
    const members = db.members.filter((x) => x.boardId === b.id);
    return { ...b, role: m.role, cardCount: db.cards.filter((c) => c.boardId === b.id).length, memberCount: members.length, members: members.slice(0, 5).map((x) => pub(x.userId)) };
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
}));
route("POST", "/boards", (_p, { body }, me) => {
  const b = mkBoard(String(body.title).trim(), String(body.description ?? ""), body.color ?? "#2ee6a6", me);
  if (body.template !== "empty") ["To do", "In progress", "Review", "Done"].forEach((t, i) => db.lists.push({ id: uid("ls"), boardId: b.id, title: t, position: (i + 1) * STEP }));
  for (const [n, c] of [["Bug", "#f87171"], ["Feature", "#38bdf8"], ["Urgent", "#fb923c"]]) db.labels.push({ id: uid("lb"), boardId: b.id, name: n, color: c });
  log(b.id, me, "board.created", { title: b.title });
  return { board: { ...b, role: "OWNER" } };
});
route("GET", "/boards/:id", ({ id }, _c, me) => {
  const myRole = need(id, me, "view");
  return {
    board: db.boards.find((b) => b.id === id),
    myRole,
    members: db.members.filter((m) => m.boardId === id).map(memberOut),
    lists: db.lists.filter((l) => l.boardId === id).sort(sortPos),
    labels: db.labels.filter((l) => l.boardId === id),
    cards: db.cards.filter((c) => c.boardId === id).sort(sortPos),
  };
});
route("PATCH", "/boards/:id", ({ id }, { body, socketId }, me) => {
  need(id, me, "manage");
  const b = db.boards.find((x) => x.id === id)!;
  Object.assign(b, pick(body, ["title", "description", "color"]), { updatedAt: now() });
  broadcast(id, "board:updated", b, socketId);
  log(id, me, "board.updated", {});
  return { board: b };
});
route("DELETE", "/boards/:id", ({ id }, { socketId }, me) => {
  need(id, me, "manage");
  broadcast(id, "board:deleted", { boardId: id }, socketId);
  db.boards = db.boards.filter((b) => b.id !== id);
  db.members = db.members.filter((m) => m.boardId !== id);
  db.cards = db.cards.filter((c) => c.boardId !== id);
  db.lists = db.lists.filter((l) => l.boardId !== id);
  return undefined;
});
route("GET", "/boards/:id/activity", ({ id }, { query }, me) => {
  need(id, me, "view");
  const limit = Number(query.get("limit") ?? 25);
  const cardId = query.get("cardId");
  const cursor = query.get("cursor");
  let rows = db.activity.filter((a) => a.boardId === id && (!cardId || a.cardId === cardId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (cursor) rows = rows.slice(rows.findIndex((a) => a.id === cursor) + 1);
  const page = rows.slice(0, limit);
  return { items: page.map(activityOut), nextCursor: rows.length > limit ? page.at(-1)!.id : null };
});

// members, labels, invites
route("POST", "/boards/:id/members", ({ id }, { body, socketId }, me) => {
  need(id, me, "manage");
  const u = db.users.find((x) => x.username === String(body.username).toLowerCase());
  if (!u) fail(404, `No user called @${body.username}. Try aarav, neha, priya or sam.`);
  if (roleOf(id, u!.id)) fail(409, `${u!.name} is already on this board`);
  const m = { boardId: id, userId: u!.id, role: body.role ?? "MEMBER", joinedAt: now() };
  db.members.push(m);
  broadcast(id, "member:added", memberOut(m), socketId);
  log(id, me, "member.joined", { name: u!.name, role: m.role });
  return { member: memberOut(m) };
});
route("PATCH", "/boards/:id/members/:userId", ({ id, userId }, { body, socketId }, me) => {
  need(id, me, "manage");
  const m = db.members.find((x) => x.boardId === id && x.userId === userId);
  if (!m) fail(404, "Member not found");
  if (m!.role === "OWNER") fail(400, "The owner's role can't change");
  m!.role = body.role;
  broadcast(id, "member:updated", memberOut(m!), socketId);
  log(id, me, "member.role_changed", { name: pub(userId).name, role: m!.role });
  return { member: memberOut(m!) };
});
route("DELETE", "/boards/:id/members/:userId", ({ id, userId }, { socketId }, me) => {
  const target = userId === "me" ? me : userId;
  if (target === me) {
    if (need(id, me, "view") === "OWNER") fail(400, "The owner can't leave. Delete the board instead.");
  } else need(id, me, "manage");
  const m = db.members.find((x) => x.boardId === id && x.userId === target);
  if (!m || m.role === "OWNER") fail(400, "Can't remove the owner");
  db.members = db.members.filter((x) => x !== m);
  db.cards.forEach((c) => (c.assigneeIds = c.assigneeIds.filter((x) => x !== target)));
  broadcast(id, "member:removed", { userId: target }, socketId);
  log(id, me, target === me ? "member.left" : "member.removed", { name: pub(target).name });
  return undefined;
});
route("POST", "/boards/:id/labels", ({ id }, { body, socketId }, me) => {
  need(id, me, "edit");
  if (db.labels.some((l) => l.boardId === id && l.name.toLowerCase() === String(body.name).toLowerCase())) fail(409, "A label with that name exists");
  const l = { id: uid("lb"), boardId: id, name: String(body.name).trim(), color: body.color };
  db.labels.push(l);
  broadcast(id, "label:upserted", l, socketId);
  return { label: l };
});
route("PATCH", "/labels/:id", ({ id }, { body, socketId }, me) => {
  const l = db.labels.find((x) => x.id === id) ?? fail(404, "Label not found");
  need(l.boardId, me, "edit");
  Object.assign(l, pick(body, ["name", "color"]));
  broadcast(l.boardId, "label:upserted", l, socketId);
  return { label: l };
});
route("DELETE", "/labels/:id", ({ id }, { socketId }, me) => {
  const l = db.labels.find((x) => x.id === id) ?? fail(404, "Label not found");
  need(l.boardId, me, "edit");
  db.labels = db.labels.filter((x) => x.id !== id);
  db.cards.forEach((c) => (c.labelIds = c.labelIds.filter((x) => x !== id)));
  broadcast(l.boardId, "label:deleted", { id }, socketId);
  return undefined;
});
route("POST", "/boards/:id/invites", ({ id }, { body }, me) => {
  need(id, me, "manage");
  const inv: DbInvite = {
    id: uid("in"), boardId: id, token: uid("t").replace("t_", "") + Math.random().toString(36).slice(2), role: body.role ?? "MEMBER", uses: 0,
    maxUses: body.maxUses ?? null, expiresAt: day(body.expiresInDays ?? 7), createdAt: now(), revoked: false, createdById: me,
  };
  db.invites.push(inv);
  return { invite: inv };
});
route("GET", "/boards/:id/invites", ({ id }, _c, me) => {
  need(id, me, "manage");
  return { invites: db.invites.filter((i) => i.boardId === id && !i.revoked).reverse() };
});
route("DELETE", "/boards/:id/invites/:inviteId", ({ id, inviteId }, _c, me) => {
  need(id, me, "manage");
  const i = db.invites.find((x) => x.id === inviteId && x.boardId === id) ?? fail(404, "Invite not found");
  i.revoked = true;
  return undefined;
});
function usable(token: string) {
  const i = db.invites.find((x) => x.token === token && !x.revoked) ?? fail(404, "Invite not found");
  if (i.expiresAt && i.expiresAt < now()) fail(410, "This invite link has expired", "expired");
  if (i.maxUses && i.uses >= i.maxUses) fail(410, "This invite link has been used up", "used_up");
  return i;
}
route("GET", "/invites/:token", ({ token }) => {
  const i = usable(token);
  const b = db.boards.find((x) => x.id === i.boardId)!;
  return { invite: { role: i.role, board: { id: b.id, title: b.title, color: b.color, memberCount: db.members.filter((m) => m.boardId === b.id).length }, invitedBy: pub(i.createdById) } };
});
route("POST", "/invites/:token/accept", ({ token }, _c, me) => {
  const i = usable(token);
  if (roleOf(i.boardId, me)) return { boardId: i.boardId, alreadyMember: true };
  i.uses++;
  const m = { boardId: i.boardId, userId: me, role: i.role, joinedAt: now() };
  db.members.push(m);
  broadcast(i.boardId, "member:added", memberOut(m));
  log(i.boardId, me, "member.joined", { name: pub(me).name, via: "invite" });
  return { boardId: i.boardId, alreadyMember: false };
});

// lists
route("POST", "/boards/:id/lists", ({ id }, { body, socketId }, me) => {
  need(id, me, "edit");
  const l = { id: uid("ls"), boardId: id, title: String(body.title).trim(), position: position(db.lists.filter((x) => x.boardId === id)) };
  db.lists.push(l);
  broadcast(id, "list:upserted", l, socketId);
  log(id, me, "list.created", { title: l.title });
  return { list: l };
});
route("PATCH", "/lists/:id", ({ id }, { body, socketId }, me) => {
  const l = db.lists.find((x) => x.id === id) ?? fail(404, "List not found");
  need(l.boardId, me, "edit");
  if (body.title && body.title !== l.title) {
    log(l.boardId, me, "list.renamed", { from: l.title, to: body.title });
    l.title = String(body.title).trim();
  }
  if ("prevId" in body || "nextId" in body) {
    l.position = position(db.lists.filter((x) => x.boardId === l.boardId && x.id !== id), body.prevId, body.nextId);
    log(l.boardId, me, "list.moved", { title: l.title });
  }
  broadcast(l.boardId, "list:upserted", l, socketId);
  return { list: l };
});
route("DELETE", "/lists/:id", ({ id }, { socketId }, me) => {
  const l = db.lists.find((x) => x.id === id) ?? fail(404, "List not found");
  need(l.boardId, me, "edit");
  db.lists = db.lists.filter((x) => x.id !== id);
  db.cards = db.cards.filter((c) => c.listId !== id);
  broadcast(l.boardId, "list:deleted", { id }, socketId);
  log(l.boardId, me, "list.deleted", { title: l.title });
  return undefined;
});

// cards
route("POST", "/lists/:id/cards", ({ id }, { body, socketId }, me) => {
  const l = db.lists.find((x) => x.id === id) ?? fail(404, "List not found");
  need(l.boardId, me, "edit");
  const c = mkCard(l.boardId, id, String(body.title).trim(), position(db.cards.filter((x) => x.listId === id), body.prevId, body.nextId), me);
  c.description = body.description ?? "";
  broadcast(l.boardId, "card:upserted", c, socketId);
  log(l.boardId, me, "card.created", { title: c.title }, c.id);
  return { card: c };
});
const findCard = (id: string) => db.cards.find((c) => c.id === id) ?? fail(404, "Card not found");
route("GET", "/cards/:id", ({ id }, _c, me) => {
  const c = findCard(id);
  need(c.boardId, me, "view");
  return { card: c, comments: db.comments.filter((x) => x.cardId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((x) => ({ ...x, author: pub(x.authorId) })) };
});
route("PATCH", "/cards/:id", ({ id }, { body, socketId }, me) => {
  const c = findCard(id);
  need(c.boardId, me, "edit");
  if (body.version !== undefined && body.version !== c.version) fail(409, "This card was changed by someone else", "version_conflict");
  const fields = pick(body, ["title", "description", "dueDate", "completed", "labelIds", "assigneeIds"]);
  const wasDone = c.completed;
  Object.assign(c, fields, { version: c.version + 1, updatedAt: now() });
  broadcast(c.boardId, "card:upserted", c, socketId);
  if ("completed" in fields && fields.completed !== wasDone) log(c.boardId, me, fields.completed ? "card.completed" : "card.reopened", { title: c.title }, c.id);
  else log(c.boardId, me, "card.updated", { title: c.title, fields: Object.keys(fields) }, c.id);
  return { card: c };
});
route("POST", "/cards/:id/move", ({ id }, { body, socketId }, me) => {
  const c = findCard(id);
  need(c.boardId, me, "edit");
  const to = db.lists.find((l) => l.id === body.listId && l.boardId === c.boardId) ?? fail(400, "List not on this board");
  const from = db.lists.find((l) => l.id === c.listId)!;
  c.position = position(db.cards.filter((x) => x.listId === to.id && x.id !== id), body.prevId, body.nextId);
  c.listId = to.id;
  c.version++;
  c.updatedAt = now();
  broadcast(c.boardId, "card:moved", c, socketId);
  if (from.id !== to.id) log(c.boardId, me, "card.moved", { title: c.title, from: from.title, to: to.title }, c.id);
  return { card: c };
});
route("DELETE", "/cards/:id", ({ id }, { socketId }, me) => {
  const c = findCard(id);
  need(c.boardId, me, "edit");
  db.cards = db.cards.filter((x) => x.id !== id);
  broadcast(c.boardId, "card:deleted", { id, listId: c.listId }, socketId);
  log(c.boardId, me, "card.deleted", { title: c.title });
  return undefined;
});
function addComment(cardId: string, authorId: string, text: string, socketId?: string | null) {
  const c = findCard(cardId);
  const cm = { id: uid("cm"), cardId, authorId, body: text, createdAt: now(), updatedAt: now() };
  db.comments.push(cm);
  c.commentCount++;
  broadcast(c.boardId, "comment:upserted", { ...cm, author: pub(authorId) }, socketId);
  broadcast(c.boardId, "card:upserted", c, socketId);
  log(c.boardId, authorId, "comment.added", { title: c.title, preview: text.slice(0, 80) }, c.id);
  return { ...cm, author: pub(authorId) };
}
route("POST", "/cards/:id/comments", ({ id }, { body, socketId }, me) => {
  need(findCard(id).boardId, me, "edit");
  return { comment: addComment(id, me, String(body.body).trim(), socketId) };
});
route("PATCH", "/comments/:id", ({ id }, { body, socketId }, me) => {
  const cm = db.comments.find((x) => x.id === id) ?? fail(404, "Comment not found");
  if (cm.authorId !== me) fail(403, "You can only edit your own comments");
  cm.body = String(body.body).trim();
  cm.updatedAt = now();
  const out = { ...cm, author: pub(me) };
  broadcast(findCard(cm.cardId).boardId, "comment:upserted", out, socketId);
  return { comment: out };
});
route("DELETE", "/comments/:id", ({ id }, { socketId }, me) => {
  const cm = db.comments.find((x) => x.id === id) ?? fail(404, "Comment not found");
  const c = findCard(cm.cardId);
  if (cm.authorId !== me && roleOf(c.boardId, me) !== "OWNER") fail(403, "You can't delete this comment");
  db.comments = db.comments.filter((x) => x.id !== id);
  c.commentCount = Math.max(0, c.commentCount - 1);
  broadcast(c.boardId, "comment:deleted", { id, cardId: c.id }, socketId);
  broadcast(c.boardId, "card:upserted", c, socketId);
  return undefined;
});

function pick(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
}

/* ---------------- simulated teammates ---------------- */

const started = new Set<string>();
const LINES = [
  "Looks good to me 👍",
  "I'll pick this up after lunch.",
  "Pushed a fix, can someone review?",
  "Can we move the deadline by a day?",
  "Tested on mobile too, works fine.",
  "Added screenshots in the PR.",
];

function startBots(boardId: string, viewer: string) {
  if (started.has(boardId)) return;
  started.add(boardId);
  const team = db.members.filter((m) => m.boardId === boardId && m.userId !== viewer && m.role !== "VIEWER").map((m) => m.userId).slice(0, 3);
  if (!team.length) return;
  const online = new Map<string, string | null>();
  botPresence.set(boardId, online);
  // teammates come online one by one
  team.forEach((u, i) => setTimeout(() => { online.set(u, null); pushPresence(boardId); }, 1200 + i * 2500));

  let step = 0;
  const tick = () => {
    if (!db.boards.some((b) => b.id === boardId)) return;
    const watchingMine = [...sockets.values()].filter((s) => s.boardId === boardId).map((s) => s.focus);
    const cards = db.cards.filter((c) => c.boardId === boardId && !watchingMine.includes(c.id));
    const lists = db.lists.filter((l) => l.boardId === boardId).sort(sortPos);
    const actor = team[step % team.length];
    if (!online.has(actor) || !cards.length || !lists.length) return schedule();
    const kind = step % 4;
    step++;
    const card = cards[Math.floor(Math.random() * cards.length)];
    try {
      if (kind === 0) {
        // look at a card for a few seconds (shows "Neha viewing" on it)
        online.set(actor, card.id);
        pushPresence(boardId);
        setTimeout(() => { online.set(actor, null); pushPresence(boardId); }, 5000);
      } else if (kind === 1 || kind === 3) {
        // move a card one list to the right (wraps from Done back to the first list)
        const i = lists.findIndex((l) => l.id === card.listId);
        const to = lists[(i + 1) % lists.length];
        const last = db.cards.filter((c) => c.listId === to.id).sort(sortPos).at(-1);
        sessionAs(actor, () => handle("POST", `/cards/${card.id}/move`, { listId: to.id, prevId: last?.id ?? null, nextId: null }, null));
        if (to === lists.at(-1) && !card.completed) sessionAs(actor, () => handle("PATCH", `/cards/${card.id}`, { completed: true }, null));
        if (to === lists[0] && card.completed) sessionAs(actor, () => handle("PATCH", `/cards/${card.id}`, { completed: false }, null));
      } else {
        addComment(card.id, actor, LINES[Math.floor(Math.random() * LINES.length)], null);
      }
    } catch {
      /* ignore */
    }
    schedule();
  };
  const schedule = () => setTimeout(tick, 5000 + Math.random() * 4000);
  setTimeout(tick, 6000);
}

/** Runs a request as another user without touching the viewer's session. */
function sessionAs(userId: string, fn: () => Promise<unknown>) {
  const saved = sessionUser;
  sessionUser = userId;
  const p = fn();
  sessionUser = saved;
  p.catch(() => {});
}
