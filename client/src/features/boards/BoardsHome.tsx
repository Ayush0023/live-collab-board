import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Users, LayoutGrid } from "lucide-react";
import { get, post } from "../../lib/api";
import type { BoardSummary } from "../../lib/types";
import { useAuth } from "../../store/auth";
import { toast } from "../../store/toast";
import { TopNav } from "../../components/TopNav";
import { AvatarStack, Modal } from "../../components/ui";
import { timeAgo } from "../../lib/dates";

export const BOARD_COLORS = ["#2ee6a6", "#38bdf8", "#a78bfa", "#f472b6", "#fb923c", "#facc15", "#f87171", "#22d3ee"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function BoardsHome() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["boards"], queryFn: () => get<{ boards: BoardSummary[] }>("/boards") });
  const boards = data?.boards ?? [];
  const shown = useMemo(() => boards.filter((b) => b.title.toLowerCase().includes(q.toLowerCase())), [boards, q]);
  const mine = shown.filter((b) => b.role === "OWNER");
  const shared = shown.filter((b) => b.role !== "OWNER");
  const totalCards = boards.reduce((n, b) => n + b.cardCount, 0);
  const people = new Set(boards.flatMap((b) => b.members.map((m) => m.id))).size;

  return (
    <>
      <TopNav />
      <main className="page">
        <div className="home-head">
          <div style={{ flex: 1 }}>
            <h1>{greeting()}, {user?.name.split(" ")[0]}</h1>
            <p>Pick up where your team left off.</p>
          </div>
          <div className="search-box" style={{ maxWidth: 260 }}>
            <Search size={16} />
            <input className="input" placeholder="Find a board" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a board" />
          </div>
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Plus size={16} /> New board
          </button>
        </div>

        <div className="stats">
          <div className="stat glass"><b>{boards.length}</b><span>Boards</span></div>
          <div className="stat glass"><b>{totalCards}</b><span>Cards across boards</span></div>
          <div className="stat glass"><b>{people}</b><span>Teammates</span></div>
        </div>

        {isLoading ? (
          <div className="board-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 168 }} />)}</div>
        ) : error ? (
          <div className="empty glass"><h3>Couldn't load boards</h3><p className="muted">{(error as Error).message}</p></div>
        ) : boards.length === 0 ? (
          <div className="empty glass">
            <LayoutGrid size={36} color="var(--accent)" />
            <h3>Create your first board</h3>
            <p className="muted">A board holds your team's lists and cards. Start with To do, In progress, Review and Done.</p>
            <button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New board</button>
          </div>
        ) : (
          <>
            <Section title="Your boards" boards={mine} onNew={() => setCreating(true)} />
            {shared.length > 0 && <Section title="Shared with you" boards={shared} />}
            {shown.length === 0 && <p className="muted">No boards match "{q}".</p>}
          </>
        )}
      </main>
      {creating && <CreateBoardModal onClose={() => setCreating(false)} />}
    </>
  );
}

function Section({ title, boards, onNew }: { title: string; boards: BoardSummary[]; onNew?: () => void }) {
  if (!boards.length && !onNew) return null;
  return (
    <section style={{ marginBottom: 32 }}>
      <div className="section-title">{title}</div>
      <div className="board-grid">
        {boards.map((b) => (
          <Link key={b.id} to={`/b/${b.id}`} className="board-tile glass" style={{ ["--tile" as string]: b.color }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span className="tile-dot" />
              <h3>{b.title}</h3>
            </div>
            <p>{b.description || "No description yet."}</p>
            <div className="foot">
              <AvatarStack users={b.members} size="sm" max={4} />
              <span>{b.cardCount} cards</span>
              <span style={{ marginLeft: "auto" }}>{b.role === "OWNER" ? "Owner" : b.role === "VIEWER" ? "Viewer" : "Member"}</span>
            </div>
            <small className="muted" style={{ position: "relative" }}>Updated {timeAgo(b.updatedAt)}</small>
          </Link>
        ))}
        {onNew && (
          <button className="board-tile glass new-tile" onClick={onNew}>
            <Plus size={22} /> Create board
          </button>
        )}
      </div>
    </section>
  );
}

export function CreateBoardModal({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(BOARD_COLORS[0]);
  const [template, setTemplate] = useState<"kanban" | "empty">("kanban");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const qc = useQueryClient();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const { board } = await post<{ board: { id: string } }>("/boards", { title, description, color, template });
      qc.invalidateQueries({ queryKey: ["boards"] });
      toast("Board created", "success");
      nav(`/b/${board.id}`);
    } catch (err) {
      toast((err as Error).message, "error");
      setBusy(false);
    }
  }
  return (
    <Modal title="New board" onClose={onClose}>
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <label className="field">
          <span>Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Product launch" maxLength={80} autoFocus />
        </label>
        <label className="field">
          <span>Description (optional)</span>
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this board for?" maxLength={500} />
        </label>
        <div className="field">
          <span>Color</span>
          <div className="swatches">
            {BOARD_COLORS.map((c) => (
              <button type="button" key={c} className="swatch" style={{ background: c }} aria-pressed={c === color} aria-label={`Color ${c}`} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        <div className="field">
          <span>Start with</span>
          <div className="seg">
            <button type="button" aria-pressed={template === "kanban"} onClick={() => setTemplate("kanban")}>To do · In progress · Review · Done</button>
            <button type="button" aria-pressed={template === "empty"} onClick={() => setTemplate("empty")}>Empty</button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !title.trim()}><Users size={16} /> Create board</button>
        </div>
      </form>
    </Modal>
  );
}
