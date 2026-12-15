# Live Collab Board

**Live demo:** https://live-collab-board.onrender.com  
Demo login: `demo` / `demo1234`

A real-time team task board, like a small Trello. Several people open the same board, and when one of them drags a card from **To do** to **In progress**, everyone else sees it move within a moment, without refreshing.

Built with **React + TypeScript**, **Node.js / Express + Socket.IO**, **PostgreSQL + Prisma**. Dark and light themes ("Emerald Glass" design).

> **Try it without installing anything:** build the preview (`cd client && npm run build:demo`) and open `client/dist-demo/index.html` through any static server. It runs a small fake server inside the browser with sample data and three simulated teammates who move cards, comment and look at cards while you watch.

---

## Features

**Accounts and boards**
- Sign up and log in with email or username. Passwords are hashed with bcrypt; the session is a JWT in an `httpOnly` cookie.
- Many boards per person, each with its own colour and description. Start from a Kanban template (To do, In progress, Review, Done) or empty.
- Roles per board: **Owner** (everything), **Member** (add and edit cards and lists), **Viewer** (read only). Someone who isn't on a board gets a 404, so board ids don't leak.
- Invite people by **username**, or by **invite link** with a role, an expiry (1, 7 or 30 days) and an optional use limit. Links can be turned off at any time.

**Cards and lists**
- Drag and drop cards within and between lists, and reorder lists (mouse, touch and keyboard via dnd-kit).
- Card details: title, description, labels, due date (overdue / today / soon badges), done toggle, assignees, comments (edit and delete your own; the owner can remove any).
- Labels with colours, managed in board settings.
- Search and filters: text, labels, assignees ("Mine"), due date (overdue, this week, no date). Press `/` to jump to search.

**Real time**
- Every change (cards, lists, labels, members, comments, board settings) appears live for everyone on the board.
- **Presence**: avatars of who is on the board right now, and a "Neha viewing" tag on the card someone has open.
- **Optimistic updates**: your own moves and edits show instantly; if the server says no, the change is rolled back with a message.
- **Conflict safety**: each card has a version number. If two people edit the same text at once, the second save is refused and that person sees the latest version instead of silently overwriting it.
- **Activity log** for the board and per card, with "load more" paging.
- Live connection indicator, automatic reconnect and a quiet reload after reconnecting so nothing is missed.

**Polish**
- Emerald Glass design: glassy panels, soft glow, Plus Jakarta Sans, dark and light mode (remembers your choice, follows the system on first visit, no flash on load).
- Responsive down to phone width, visible focus states, reduced-motion support, friendly empty and error states, toasts and confirm dialogs.
- Security basics: helmet with a strict Content-Security-Policy, rate limiting on login and sign-up, input validation with zod everywhere, CORS limited to your front end.

---

## Architecture

```
live-collab-board/
├── client/                 React 18 + TypeScript + Vite
│   └── src/
│       ├── lib/            api client, socket, ordering maths, filters, dates
│       ├── store/          zustand stores: auth, board (live state + optimistic actions), theme, toasts
│       ├── hooks/          useBoardRealtime: joins the board room and applies live events
│       ├── features/       auth, boards home, board (columns, cards, card modal, share, settings), invite
│       ├── demo/           in-browser fake server, used only by the preview build
│       └── test/           Vitest + Testing Library tests
├── server/                 Express 5 + Socket.IO 4 + Prisma 6
│   ├── prisma/             schema, migrations, demo seed
│   ├── src/
│   │   ├── routes/         auth, boards, members/labels/invites, lists, cards/comments
│   │   ├── realtime/       Socket.IO setup, rooms, presence, broadcast()
│   │   ├── lib/            access checks, ordering, activity log, serializers, errors
│   │   └── middleware/     auth, validation, error handler
│   └── tests/              Vitest + Supertest + socket.io-client tests against a real Postgres
├── Dockerfile              one image: API + websockets + built React app
└── docker-compose.yml      Postgres + app
```

**Data model (PostgreSQL via Prisma):** `User`, `Board`, `BoardMember` (role), `Invite`, `List`, `Card`, `Label`, `CardLabel`, `CardAssignee`, `Comment`, `Activity`. Deleting a board removes everything under it (cascades).

**Ordering:** lists and cards have a floating-point `position`. Dropping a card between two others gives it the midpoint, so a move updates **one row**. When the gap between two neighbours gets too small (after many moves in one spot) the server renumbers that list in one transaction. The client sends `prevId` / `nextId`, not a raw number, so the server always decides the final position.

## Real-time design

1. **Writes go over REST, not the socket.** The client calls e.g. `POST /api/cards/:id/move`. The route checks the user's role, writes to Postgres, then calls `broadcast(boardId, "card:moved", card)`.
2. **Rooms per board.** When a board opens, the client emits `board:join`; the server checks membership and puts the socket in room `board:<id>`. Only members receive that board's events.
3. **No echo to the sender.** Each request carries the sender's socket id (`x-socket-id` header), and the broadcast skips that socket, because the sender already applied the change optimistically.
4. **Optimistic UI with rollback.** The board store applies a move or edit at once, then replaces it with the server's copy, or restores the old copy and shows a toast if the request fails.
5. **Versions against lost updates.** Text edits send the card's `version`; the server returns `409` if it changed in the meantime. Incoming live events with an older version than the one on screen are ignored.
6. **Presence** is kept in server memory: which users have sockets in each board room, and which card each is viewing (`card:focus`). Any change emits `presence:update` to the room.
7. **Access changes take effect live.** Removing a member kicks their sockets out of the room (`board:removed`); changing a role makes their client reload with the new permissions.
8. **Reconnects.** If the socket drops, the badge shows "Offline"; on reconnect the client re-joins and silently reloads the board, so any events missed while offline are covered.

The socket handshake is authenticated with the same JWT cookie as the REST API.

> Scaling note: presence and rooms live in one Node process. To run several server instances you would add the Socket.IO Redis adapter and move presence to Redis. One instance is plenty for this project.

---

## Run it locally

You need **Node.js 20+** and **PostgreSQL 14+** (or Docker for the database).

```bash
# 1. Database (pick one)
docker compose up -d db                 # easiest
# or create databases "collab" and "collab_test" in your own Postgres

# 2. Server
cd server
cp .env.example .env                    # edit if your Postgres user/password differ
npm install
npx prisma migrate dev                  # creates the tables
npm run db:seed                         # demo data: login demo / demo1234
npm run dev                             # http://localhost:4000

# 3. Client (new terminal)
cd client
npm install
npm run dev                             # http://localhost:5173
```

Open http://localhost:5173 and log in as **demo / demo1234**. To see real-time sync, open a second browser (or a private window), log in as **neha / demo1234**, and open the same "Product launch" board.

Other demo users: `aarav`, `priya` (members), `sam` (viewer). All use the password `demo1234`.

### Run everything with Docker

```bash
docker compose up --build
docker compose exec app npm run db:seed
```

Then open http://localhost:4000.

## Tests

```bash
cd server && npm test        # 36 tests: auth, boards, roles, invites, cards, ordering, real-time (needs TEST_DATABASE_URL)
cd client && npm test        # 19 tests: ordering, filters, dates, sign-up checks, optimistic store, components
cd client && npm run test:demo   # full-app smoke test against the in-browser preview server
```

Server tests run against a separate database (its name must contain `test`); they apply migrations and wipe it between tests.

---

## Deploy for free (one service)

The server can serve the built React app itself, so the whole thing is **one web service + one database**. Same origin means no CORS or cross-site cookie trouble.

**Database: [Neon](https://neon.tech) (free Postgres)**
1. Create a project and copy the connection string (it ends with `?sslmode=require`).

**App: [Render](https://render.com) free web service** (supports WebSockets)
1. Push this repo to GitHub, then on Render: New → Web Service → pick the repo.
2. Settings:
   - Runtime: Node
   - Build command:
     ```
     cd client && npm ci --include=dev && npm run build && cd ../server && npm ci --include=dev && npx prisma generate && npm run build
     ```
   - Start command:
     ```
     cd server && npx prisma migrate deploy && node dist/index.js
     ```
3. Environment variables:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = your Neon connection string
   - `JWT_SECRET` = a random string of 32+ characters
   - `CLIENT_ORIGIN` = your Render URL, e.g. `https://live-collab-board.onrender.com`
4. Deploy. For demo data, either open the Render shell and run `cd server && npm run db:seed`, or set `SEED_DEMO_ON_START=true` so the demo users and boards are reloaded each time the service starts (handy on the free plan, which has no shell). With Docker on Render, leave the Docker Command empty so the image's `scripts/start.sh` runs.

Free Render services sleep after about 15 minutes without visits, so the first visit after a break takes a little while to wake up.

**Front end and back end on different sites?** (e.g. Vercel + Render) Build the client with `VITE_API_URL=https://your-api.onrender.com`, and set `CROSS_SITE_COOKIES=true` and `CLIENT_ORIGIN=https://your-frontend.vercel.app` on the server. The one-service setup above is simpler.

## Environment variables (server)

| Name | What it is |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `TEST_DATABASE_URL` | Separate database for `npm test` (name must contain `test`) |
| `JWT_SECRET` | Secret for signing login tokens (32+ chars in production) |
| `PORT` | Port to listen on (default 4000) |
| `CLIENT_ORIGIN` | Allowed front-end origin(s), comma separated |
| `CROSS_SITE_COOKIES` | `true` only when front end and API are on different sites |
| `COOKIE_SECURE` | `false` to run the production build over plain http (local Docker) |
| `CLIENT_DIST` | Where the built React app is (default `../client/dist`) |
| `SEED_DEMO_ON_START` | `true` to reload the demo data on every start (Docker image only) |

## API overview

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | cookie session |
| GET/PATCH | `/api/auth/me` | current user |
| GET/POST | `/api/boards` | my boards / create |
| GET/PATCH/DELETE | `/api/boards/:id` | full board (lists, cards, labels, members, my role) |
| GET | `/api/boards/:id/activity?cursor=&cardId=` | paged activity |
| GET | `/api/boards/:id/search?q=&labelId=&assigneeId=&due=` | server-side search |
| GET/POST/PATCH/DELETE | `/api/boards/:id/members[/:userId]` | `me` to leave |
| POST/GET/DELETE | `/api/boards/:id/invites[/:inviteId]` | invite links |
| GET / POST | `/api/invites/:token`, `/api/invites/:token/accept` | preview and join |
| POST/PATCH/DELETE | `/api/boards/:id/labels`, `/api/labels/:id` | labels |
| POST/PATCH/DELETE | `/api/boards/:id/lists`, `/api/lists/:id` | lists (PATCH with prevId/nextId to reorder) |
| POST | `/api/lists/:id/cards` | create card |
| GET/PATCH/DELETE | `/api/cards/:id` | card + comments; PATCH accepts `version` |
| POST | `/api/cards/:id/move` | `{ listId, prevId, nextId }` |
| POST/PATCH/DELETE | `/api/cards/:id/comments`, `/api/comments/:id` | comments |

Socket events from server: `card:upserted`, `card:moved`, `card:deleted`, `list:upserted`, `list:deleted`, `label:upserted`, `label:deleted`, `member:added|updated|removed`, `board:updated`, `board:deleted`, `board:removed`, `comment:upserted`, `comment:deleted`, `activity:new`, `presence:update`. From client: `board:join` (with ack), `board:leave`, `card:focus`.
