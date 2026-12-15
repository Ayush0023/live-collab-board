/**
 * Demo data: 5 users (password for all: demo1234) and 2 boards full of cards.
 * Run: npm run db:seed   (safe to run again: it wipes and refills the demo data)
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const STEP = 1024;
const day = (n: number) => new Date(Date.now() + n * 864e5);

const USERS = [
  { username: "demo", name: "Demo User", email: "demo@example.com", avatarColor: "#2ee6a6" },
  { username: "aarav", name: "Aarav Sharma", email: "aarav@example.com", avatarColor: "#38bdf8" },
  { username: "neha", name: "Neha Mehta", email: "neha@example.com", avatarColor: "#a78bfa" },
  { username: "priya", name: "Priya Joshi", email: "priya@example.com", avatarColor: "#f472b6" },
  { username: "sam", name: "Sameer Verma", email: "sam@example.com", avatarColor: "#fb923c" },
];

async function main() {
  await prisma.user.deleteMany({ where: { email: { in: USERS.map((u) => u.email) } } }); // cascades boards they own
  const passwordHash = await bcrypt.hash("demo1234", 11);
  const u: Record<string, string> = {};
  for (const x of USERS) u[x.username] = (await prisma.user.create({ data: { ...x, passwordHash } })).id;

  // ---------- Board 1 ----------
  const b1 = await prisma.board.create({
    data: {
      title: "Product launch",
      description: "Everything we need to ship v1 of the app by month end.",
      color: "#2ee6a6",
      ownerId: u.demo,
      members: {
        create: [
          { userId: u.demo, role: "OWNER" },
          { userId: u.aarav, role: "MEMBER" },
          { userId: u.neha, role: "MEMBER" },
          { userId: u.priya, role: "MEMBER" },
          { userId: u.sam, role: "VIEWER" },
        ],
      },
      labels: {
        create: [
          { name: "Frontend", color: "#38bdf8" },
          { name: "Backend", color: "#a78bfa" },
          { name: "Bug", color: "#f87171" },
          { name: "Design", color: "#f472b6" },
          { name: "Urgent", color: "#fb923c" },
          { name: "Docs", color: "#2dd4bf" },
        ],
      },
    },
    include: { labels: true },
  });
  const L = Object.fromEntries(b1.labels.map((l) => [l.name, l.id]));

  const lists: Record<string, { title: string; cards: Array<{ t: string; d?: string; due?: number; done?: boolean; labels?: string[]; who?: string[]; comments?: Array<[string, string]> }> }> = {
    todo: {
      title: "To do",
      cards: [
        { t: "Login page with remember me", due: 3, labels: ["Frontend"], who: ["demo"], d: "Email or username login, show password toggle, friendly errors." },
        { t: "Write API docs for boards", due: 5, labels: ["Docs"], who: ["neha"] },
        { t: "Invite link with expiry", due: 1, labels: ["Backend", "Urgent"], who: ["aarav", "demo"], comments: [["aarav", "Tokens should be random, not the board id."], ["demo", "Agreed, 7 day default expiry."]] },
        { t: "Empty state illustrations", labels: ["Design"], who: ["priya"] },
      ],
    },
    doing: {
      title: "In progress",
      cards: [
        { t: "Real-time card sync with Socket.IO", due: 2, labels: ["Backend"], who: ["aarav"], d: "Broadcast after DB write, skip the sender's own socket.", comments: [["neha", "Frontend side is hooked up, testing with two tabs."]] },
        { t: "Dark mode polish", due: 4, labels: ["Design", "Frontend"], who: ["priya", "demo"] },
        { t: "Activity log pagination", labels: ["Backend"], who: ["neha"] },
      ],
    },
    review: {
      title: "Review",
      cards: [{ t: "Fix drag jitter on Safari", due: -1, labels: ["Bug"], who: ["priya"], comments: [["priya", "Happens only with trackpad, PR is up."]] }],
    },
    done: {
      title: "Done",
      cards: [
        { t: "Database schema with Prisma", due: -4, done: true, labels: ["Backend"], who: ["aarav"] },
        { t: "Landing page hero", due: -6, done: true, labels: ["Design"], who: ["priya"] },
        { t: "Password hashing with bcrypt", due: -5, done: true, labels: ["Backend"], who: ["demo"] },
      ],
    },
  };

  let li = 0;
  for (const def of Object.values(lists)) {
    const list = await prisma.list.create({ data: { boardId: b1.id, title: def.title, position: ++li * STEP } });
    let ci = 0;
    for (const c of def.cards) {
      const card = await prisma.card.create({
        data: {
          boardId: b1.id,
          listId: list.id,
          title: c.t,
          description: c.d ?? "",
          position: ++ci * STEP,
          dueDate: c.due === undefined ? null : day(c.due),
          completed: !!c.done,
          createdById: u.demo,
          labels: { create: (c.labels ?? []).map((n) => ({ labelId: L[n] })) },
          assignees: { create: (c.who ?? []).map((n) => ({ userId: u[n] })) },
          comments: { create: (c.comments ?? []).map(([who, body]) => ({ authorId: u[who], body })) },
        },
      });
      await prisma.activity.create({
        data: { boardId: b1.id, cardId: card.id, actorId: u.demo, type: "card.created", data: { title: c.t } },
      });
    }
  }
  await prisma.activity.create({
    data: { boardId: b1.id, actorId: u.aarav, type: "card.moved", data: { title: "Real-time card sync with Socket.IO", from: "To do", to: "In progress" } },
  });

  // ---------- Board 2 ----------
  const b2 = await prisma.board.create({
    data: {
      title: "College fest",
      description: "Tech fest planning: events, sponsors, volunteers.",
      color: "#fb923c",
      ownerId: u.aarav,
      members: { create: [{ userId: u.aarav, role: "OWNER" }, { userId: u.demo, role: "MEMBER" }] },
      labels: { create: [{ name: "Sponsors", color: "#facc15" }, { name: "Events", color: "#38bdf8" }] },
    },
  });
  const titles = ["Ideas", "Doing", "Done"];
  for (const [i, t] of titles.entries()) {
    const list = await prisma.list.create({ data: { boardId: b2.id, title: t, position: (i + 1) * STEP } });
    if (i === 0) {
      for (const [j, ct] of ["Hackathon theme", "Sponsor deck", "Volunteer sign-up form"].entries()) {
        await prisma.card.create({ data: { boardId: b2.id, listId: list.id, title: ct, position: (j + 1) * STEP, createdById: u.aarav } });
      }
    }
  }

  console.log("Seeded. Log in as demo / demo1234 (others: aarav, neha, priya, sam, same password).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
