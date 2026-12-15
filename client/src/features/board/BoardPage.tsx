import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Activity as ActivityIcon, ArrowLeft, Eye, Search, Settings, UserPlus } from "lucide-react";
import { useBoard, canEdit, isOwner } from "../../store/board";
import { useAuth } from "../../store/auth";
import { useBoardRealtime, type Connection } from "../../hooks/useBoardRealtime";
import { byPosition, moveInColumns, neighbours } from "../../lib/order";
import { emptyFilters, isFiltering, matches, type Filters } from "../../lib/filters";
import type { Card } from "../../lib/types";
import { TopNav } from "../../components/TopNav";
import { Avatar, Spinner } from "../../components/ui";
import { AddList, Column } from "./Column";
import { CardView } from "./CardItem";
import { FilterBar } from "./FilterBar";
import { ActivityPanel } from "./ActivityPanel";
import { CardModal } from "./CardModal";
import { ShareModal } from "./ShareModal";
import { BoardSettingsModal } from "./BoardSettingsModal";

export function BoardPage() {
  const { boardId } = useParams();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const openCardId = params.get("card");
  const me = useAuth((s) => s.user);

  const status = useBoard((s) => s.status);
  const board = useBoard((s) => s.board);
  const myRole = useBoard((s) => s.myRole);
  const lists = useBoard((s) => s.lists);
  const cards = useBoard((s) => s.cards);
  const labels = useBoard((s) => s.labels);
  const members = useBoard((s) => s.members);
  const presence = useBoard((s) => s.presence);

  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [showActivity, setShowActivity] = useState(() => window.innerWidth > 1200);
  const [modal, setModal] = useState<null | "share" | "settings">(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (boardId) useBoard.getState().load(boardId);
    return () => useBoard.getState().reset();
  }, [boardId]);
  const connection = useBoardRealtime(status === "ready" ? boardId : undefined);

  // "/" focuses search (like GitHub / Linear)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(t.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const editable = canEdit(myRole);
  const filtering = isFiltering(filters);
  const orderedLists = useMemo(() => Object.values(lists).sort(byPosition), [lists]);

  /** listId -> visible card ids, in order */
  const baseCols = useMemo(() => {
    const cols: Record<string, string[]> = {};
    for (const l of orderedLists) cols[l.id] = [];
    const now = new Date();
    for (const c of Object.values(cards).sort(byPosition)) {
      if (cols[c.listId] && (!filtering || matches(c, filters, now))) cols[c.listId].push(c.id);
    }
    return cols;
  }, [orderedLists, cards, filters, filtering]);

  // ---------- drag and drop ----------
  const [dragCols, setDragCols] = useState<Record<string, string[]> | null>(null);
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const cols = dragCols ?? baseCols;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const findCol = useCallback(
    (id: string, c: Record<string, string[]>) => (id.startsWith("col:") ? id.slice(4) : Object.keys(c).find((k) => c[k].includes(id))),
    [],
  );

  const onDragStart = (e: DragStartEvent) => {
    if (e.active.data.current?.type === "card") {
      setActiveCard(cards[String(e.active.id)] ?? null);
      setDragCols(baseCols);
    }
  };
  const onDragOver = (e: DragOverEvent) => {
    if (!activeCard || !e.over || !dragCols) return;
    const activeId = String(e.active.id);
    const overId = String(e.over.id);
    if (overId.startsWith("list:")) return;
    const from = findCol(activeId, dragCols);
    const to = findCol(overId, dragCols);
    if (!from || !to || from === to) return;
    const overIndex = overId.startsWith("col:") ? dragCols[to].length : dragCols[to].indexOf(overId);
    setDragCols(moveInColumns(dragCols, activeId, to, overIndex));
  };
  const onDragEnd = (e: DragEndEvent) => {
    const activeId = String(e.active.id);
    // List reordering
    if (e.active.data.current?.type === "list") {
      const overId = e.over ? String(e.over.id) : null;
      if (!overId || overId === activeId || !overId.startsWith("list:")) return;
      const ids = orderedLists.map((l) => `list:${l.id}`);
      const next = arrayMove(ids, ids.indexOf(activeId), ids.indexOf(overId)).map((x) => x.slice(5));
      const n = neighbours(next, activeId.slice(5));
      useBoard.getState().moveList(activeId.slice(5), n.prevId, n.nextId);
      return;
    }
    // Card move
    const card = activeCard;
    const current = dragCols;
    setActiveCard(null);
    setDragCols(null);
    if (!card || !current || !e.over) return;
    const overId = String(e.over.id);
    const to = findCol(activeId, current);
    if (!to) return;
    let column = current[to];
    if (!overId.startsWith("col:") && !overId.startsWith("list:") && column.includes(overId)) {
      column = arrayMove(column, column.indexOf(activeId), column.indexOf(overId));
    }
    const n = neighbours(column, activeId);
    const original = baseCols[card.listId] ?? [];
    const unchanged = to === card.listId && neighbours(original, activeId).prevId === n.prevId && neighbours(original, activeId).nextId === n.nextId;
    if (!unchanged) useBoard.getState().moveCard(activeId, to, n.prevId, n.nextId);
  };

  const openCard = useCallback(
    (id: string) => setParams((p) => { p.set("card", id); return p; }),
    [setParams],
  );
  const closeCard = useCallback(() => setParams((p) => { p.delete("card"); return p; }), [setParams]);

  if (status === "loading" || status === "idle") {
    return (
      <>
        <TopNav />
        <div className="columns" style={{ paddingTop: 80 }}>
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ flex: "0 0 292px", height: 360 - i * 50 }} />)}
        </div>
      </>
    );
  }
  if (status === "gone" || status === "error") {
    return (
      <>
        <TopNav />
        <div className="center-page">
          <div className="invite-card glass">
            <h2>{status === "gone" ? "Board not found" : "Couldn't load this board"}</h2>
            <p className="muted">{status === "gone" ? "It may have been deleted, or you're not a member any more." : useBoard.getState().error}</p>
            <Link to="/" className="btn btn-primary">Back to your boards</Link>
          </div>
        </div>
      </>
    );
  }
  if (!board) return <Spinner />;

  const online = presence;
  const memberList = Object.values(members);

  return (
    <div className="board-page" style={{ ["--tile" as string]: board.color }}>
      <TopNav />
      <BoardHeader
        title={board.title}
        color={board.color}
        owner={isOwner(myRole)}
        connection={connection}
        searchRef={searchRef}
        q={filters.q}
        onQ={(q) => setFilters({ ...filters, q })}
        online={online}
        meId={me?.id}
        onShare={() => setModal("share")}
        onSettings={() => setModal("settings")}
        onActivity={() => setShowActivity((s) => !s)}
        activityOpen={showActivity}
        onBack={() => nav("/")}
      />
      <FilterBar filters={filters} setFilters={setFilters} labels={Object.values(labels)} members={memberList} meId={me?.id} viewer={!editable} />

      <div className="board-body">
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveCard(null); setDragCols(null); }}>
          <div className="columns">
            <SortableContext items={orderedLists.map((l) => `list:${l.id}`)} strategy={horizontalListSortingStrategy}>
              {orderedLists.map((l) => (
                <Column
                  key={l.id}
                  list={l}
                  cards={(cols[l.id] ?? []).map((id) => cards[id]).filter(Boolean)}
                  labels={labels}
                  members={members}
                  presence={presence.filter((p) => p.id !== me?.id)}
                  editable={editable}
                  filtering={filtering}
                  onOpen={openCard}
                />
              ))}
            </SortableContext>
            {editable && <AddList />}
          </div>
          <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2,0.8,0.2,1)" }}>
            {activeCard ? <CardView card={activeCard} labels={labels} members={members} overlay /> : null}
          </DragOverlay>
        </DndContext>
        {showActivity && <ActivityPanel boardId={board.id} onClose={() => setShowActivity(false)} onOpenCard={openCard} />}
      </div>

      {openCardId && cards[openCardId] && <CardModal cardId={openCardId} onClose={closeCard} />}
      {modal === "share" && <ShareModal onClose={() => setModal(null)} />}
      {modal === "settings" && <BoardSettingsModal onClose={() => setModal(null)} />}
    </div>
  );
}

function BoardHeader(props: {
  title: string;
  color: string;
  owner: boolean;
  connection: Connection;
  searchRef: React.RefObject<HTMLInputElement>;
  q: string;
  onQ: (q: string) => void;
  online: { id: string; name: string; avatarColor: string; username: string }[];
  meId?: string;
  onShare: () => void;
  onSettings: () => void;
  onActivity: () => void;
  activityOpen: boolean;
  onBack: () => void;
}) {
  const [title, setTitle] = useState(props.title);
  useEffect(() => setTitle(props.title), [props.title]);
  const save = () => {
    const t = title.trim();
    if (t && t !== props.title) useBoard.getState().updateBoard({ title: t });
    else setTitle(props.title);
  };
  const connLabel = props.connection === "live" ? "Live" : props.connection === "offline" ? "Reconnecting…" : "Connecting…";
  return (
    <div className="board-head">
      <button className="icon-btn hide-sm" onClick={props.onBack} aria-label="Back to boards"><ArrowLeft size={18} /></button>
      <div className="board-title">
        <span className="tile-dot" style={{ ["--tile" as string]: props.color }} />
        <input
          value={title}
          disabled={!props.owner}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          aria-label="Board title"
          size={Math.max(6, title.length)}
          maxLength={80}
        />
      </div>
      <span className={`conn ${props.connection}`} title="Real-time connection"><i />{connLabel}</span>
      <div className="search-box">
        <Search size={15} />
        <input ref={props.searchRef} className="input" placeholder="Search cards" value={props.q} onChange={(e) => props.onQ(e.target.value)} aria-label="Search cards" />
        {!props.q && <span className="kbd hide-sm">/</span>}
      </div>
      <div className="spacer" />
      <div className="avatar-stack" aria-label={`${props.online.length} online`} title="Online now">
        {props.online.slice(0, 5).map((u) => <Avatar key={u.id} user={u} online title={`${u.name}${u.id === props.meId ? " (you)" : ""} is online`} />)}
      </div>
      <button className={`icon-btn ${props.activityOpen ? "" : ""}`} onClick={props.onActivity} aria-label="Toggle activity" aria-pressed={props.activityOpen} title="Activity"><ActivityIcon size={18} /></button>
      <button className="icon-btn" onClick={props.onSettings} aria-label="Board settings" title="Board settings"><Settings size={18} /></button>
      <button className="btn btn-primary btn-sm" onClick={props.onShare}><UserPlus size={15} /> <span className="hide-sm">Share</span></button>
    </div>
  );
}

export function ViewerNote() {
  return <span className="viewer-note"><Eye size={15} /> You can view this board but not change it</span>;
}
