import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlignLeft, CalendarDays, Check, CheckCircle2, Circle, Columns3, MessageSquare, Tag, Trash2, Users } from "lucide-react";
import { del, get, patch, post } from "../../lib/api";
import type { Activity, Card, Comment } from "../../lib/types";
import { useBoard, canEdit, isOwner } from "../../store/board";
import { useAuth } from "../../store/auth";
import { toast } from "../../store/toast";
import { confirmDialog } from "../../store/confirm";
import { dueState, fromDateInput, timeAgo, toDateInput } from "../../lib/dates";
import { activityText } from "../../lib/activityText";
import { byPosition, cardsInList } from "../../lib/order";
import { focusCard } from "../../hooks/useBoardRealtime";
import { Avatar, LabelChip, Modal } from "../../components/ui";

export function CardModal({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const card = useBoard((s) => s.cards[cardId]);
  const lists = useBoard((s) => s.lists);
  const labels = useBoard((s) => s.labels);
  const members = useBoard((s) => s.members);
  const myRole = useBoard((s) => s.myRole);
  const presence = useBoard((s) => s.presence);
  const me = useAuth((s) => s.user);
  const editable = canEdit(myRole);
  const { updateCard } = useBoard.getState();

  // Let teammates see that I'm looking at this card.
  useEffect(() => {
    focusCard(cardId);
    return () => focusCard(null);
  }, [cardId]);

  const detail = useQuery({ queryKey: ["card", cardId], queryFn: () => get<{ card: Card; comments: Comment[] }>(`/cards/${cardId}`) });
  const history = useQuery({
    queryKey: ["card-activity", cardId],
    queryFn: () => get<{ items: Activity[] }>(`/boards/${card?.boardId}/activity?cardId=${cardId}&limit=15`),
    enabled: !!card,
  });

  if (!card) return null;
  const list = lists[card.listId];
  const others = presence.filter((p) => p.cardId === cardId && p.id !== me?.id);
  const ds = dueState(card.dueDate, card.completed);
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <Modal onClose={onClose} wide label={`Card ${card.title}`}>
      <div className="card-modal">
        <div>
          <TitleEditor card={card} editable={editable} />
          <div className="card-sub">
            <span>in list <b>{list?.title}</b></span>
            {card.completed && <span className="badge accent"><CheckCircle2 size={12} /> Done</span>}
            {ds === "overdue" && <span className="due overdue">Overdue</span>}
            {others.length > 0 && (
              <span className="viewers-line">
                {others.map((o) => <Avatar key={o.id} user={o} size="sm" online />)} also viewing
              </span>
            )}
          </div>

          {card.labelIds.length > 0 && (
            <div className="block" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {card.labelIds.map((id) => labels[id] && <LabelChip key={id} name={labels[id].name} color={labels[id].color} />)}
            </div>
          )}

          <div className="block">
            <h4><AlignLeft size={14} /> Description</h4>
            <DescriptionEditor card={card} editable={editable} />
          </div>

          <div className="block">
            <h4><MessageSquare size={14} /> Comments</h4>
            <Comments cardId={cardId} comments={detail.data?.comments} loading={detail.isLoading} editable={editable} meId={me?.id} owner={isOwner(myRole)} />
          </div>

          <div className="block">
            <h4>History</h4>
            {(history.data?.items ?? []).map((a) => (
              <div key={a.id} className="feed-item" style={{ padding: "6px 0" }}>
                <Avatar user={a.actor} size="sm" />
                <div><b>{a.actor.name}</b> {activityText(a)}<time>{timeAgo(a.createdAt)}</time></div>
              </div>
            ))}
          </div>
        </div>

        <div className="side-col">
          <button
            className={`btn ${card.completed ? "btn-ghost" : "btn-primary"} toggle-done`}
            disabled={!editable}
            onClick={() => updateCard(cardId, { completed: !card.completed })}
          >
            {card.completed ? <><Circle size={16} /> Mark not done</> : <><CheckCircle2 size={16} /> Mark done</>}
          </button>

          <div>
            <h4><Columns3 size={12} /> List</h4>
            <select
              className="select"
              value={card.listId}
              disabled={!editable}
              aria-label="Move to list"
              onChange={(e) => {
                const to = e.target.value;
                const last = cardsInList(useBoard.getState().cards, to).at(-1);
                useBoard.getState().moveCard(cardId, to, last?.id ?? null, null);
              }}
            >
              {Object.values(lists).sort(byPosition).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </div>

          <div>
            <h4><CalendarDays size={12} /> Due date</h4>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                type="date"
                className="input"
                disabled={!editable}
                value={toDateInput(card.dueDate)}
                onChange={(e) => updateCard(cardId, { dueDate: fromDateInput(e.target.value) })}
                aria-label="Due date"
              />
              {card.dueDate && editable && <button className="btn btn-ghost btn-sm" onClick={() => updateCard(cardId, { dueDate: null })}>Clear</button>}
            </div>
          </div>

          <div>
            <h4><Users size={12} /> Assignees</h4>
            <div className="pick-list">
              {Object.values(members).filter((m) => m.role !== "VIEWER" || card.assigneeIds.includes(m.id)).map((m) => {
                const on = card.assigneeIds.includes(m.id);
                return (
                  <button key={m.id} className="pick" aria-pressed={on} disabled={!editable} onClick={() => updateCard(cardId, { assigneeIds: toggle(card.assigneeIds, m.id) })}>
                    <Avatar user={m} size="sm" /> {m.name}{m.id === me?.id ? " (you)" : ""}
                    {on && <Check size={15} className="check" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h4><Tag size={12} /> Labels</h4>
            <div className="pick-list">
              {Object.values(labels).map((l) => {
                const on = card.labelIds.includes(l.id);
                return (
                  <button key={l.id} className="pick" aria-pressed={on} disabled={!editable} onClick={() => updateCard(cardId, { labelIds: toggle(card.labelIds, l.id) })}>
                    <LabelChip name={l.name} color={l.color} />
                    {on && <Check size={15} className="check" />}
                  </button>
                );
              })}
            </div>
          </div>

          {editable && (
            <button
              className="btn btn-danger"
              onClick={async () => {
                const ok = await confirmDialog({ title: "Delete this card?", body: `"${card.title}" and its comments will be removed for everyone.`, confirmLabel: "Delete card", danger: true });
                if (!ok) return;
                onClose();
                useBoard.getState().deleteCard(cardId);
              }}
            >
              <Trash2 size={15} /> Delete card
            </button>
          )}
          <small className="muted">Created {timeAgo(card.createdAt)}</small>
        </div>
      </div>
    </Modal>
  );
}

function TitleEditor({ card, editable }: { card: Card; editable: boolean }) {
  const [v, setV] = useState(card.title);
  useEffect(() => setV(card.title), [card.title]);
  const save = () => {
    const t = v.trim();
    if (t && t !== card.title) useBoard.getState().updateCard(card.id, { title: t }, { checkVersion: true });
    else setV(card.title);
  };
  return (
    <textarea
      className="title-input"
      rows={1}
      value={v}
      disabled={!editable}
      maxLength={200}
      onChange={(e) => setV(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
      aria-label="Card title"
    />
  );
}

function DescriptionEditor({ card, editable }: { card: Card; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(card.description);
  useEffect(() => { if (!editing) setV(card.description); }, [card.description, editing]);
  if (!editing) {
    return (
      <div className={`desc-view ${card.description ? "" : "empty-desc"}`} onClick={() => editable && setEditing(true)} role={editable ? "button" : undefined} tabIndex={editable ? 0 : -1}
        onKeyDown={(e) => e.key === "Enter" && editable && setEditing(true)}>
        {card.description || (editable ? "Add more detail…" : "No description")}
      </div>
    );
  }
  const save = async () => {
    const ok = v === card.description || (await useBoard.getState().updateCard(card.id, { description: v }, { checkVersion: true }));
    if (ok) setEditing(false);
  };
  return (
    <div className="composer">
      <textarea className="textarea" autoFocus value={v} maxLength={5000} onChange={(e) => setV(e.target.value)} aria-label="Description"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); if (e.key === "Escape") { e.stopPropagation(); setEditing(false); } }} />
      <div className="composer-actions">
        <button className="btn btn-primary btn-sm" onClick={save}>Save</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
        <small className="muted hide-sm">Ctrl + Enter to save</small>
      </div>
    </div>
  );
}

function Comments({ cardId, comments, loading, editable, meId, owner }: { cardId: string; comments?: Comment[]; loading: boolean; editable: boolean; meId?: string; owner: boolean }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const setComments = (fn: (c: Comment[]) => Comment[]) =>
    qc.setQueryData<{ card: Card; comments: Comment[] }>(["card", cardId], (old) => (old ? { ...old, comments: fn(old.comments) } : old));
  const bumpCount = (d: number) => {
    const c = useBoard.getState().cards[cardId];
    if (c) useBoard.getState().applyCard({ ...c, commentCount: Math.max(0, c.commentCount + d) });
  };

  const send = async () => {
    const t = body.trim();
    if (!t) return;
    setBusy(true);
    try {
      const { comment } = await post<{ comment: Comment }>(`/cards/${cardId}/comments`, { body: t });
      setComments((cs) => [...cs.filter((c) => c.id !== comment.id), comment]);
      bumpCount(1);
      setBody("");
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const saveEdit = async (id: string) => {
    try {
      const { comment } = await patch<{ comment: Comment }>(`/comments/${id}`, { body: editBody });
      setComments((cs) => cs.map((c) => (c.id === id ? comment : c)));
      setEditingId(null);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  const remove = async (id: string) => {
    if (!(await confirmDialog({ title: "Delete comment?", confirmLabel: "Delete", danger: true }))) return;
    try {
      await del(`/comments/${id}`);
      setComments((cs) => cs.filter((c) => c.id !== id));
      bumpCount(-1);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <div>
      {editable && (
        <div className="composer">
          <textarea className="textarea" style={{ minHeight: 70 }} placeholder="Write a comment…" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} aria-label="New comment" />
          {body.trim() && <div className="composer-actions"><button className="btn btn-primary btn-sm" disabled={busy} onClick={send}>Comment</button></div>}
        </div>
      )}
      {loading && <div className="skeleton" style={{ height: 60, marginTop: 12 }} />}
      {(comments ?? []).map((c) => (
        <div className="comment" key={c.id}>
          <Avatar user={c.author} />
          <div className="comment-body">
            <div className="who"><b>{c.author.name}</b><time>{timeAgo(c.createdAt)}{c.updatedAt !== c.createdAt ? " · edited" : ""}</time></div>
            {editingId === c.id ? (
              <div className="composer" style={{ marginTop: 6 }}>
                <textarea className="textarea" style={{ minHeight: 60 }} value={editBody} onChange={(e) => setEditBody(e.target.value)} autoFocus aria-label="Edit comment" />
                <div className="composer-actions">
                  <button className="btn btn-primary btn-sm" onClick={() => saveEdit(c.id)}>Save</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <p>{c.body}</p>
            )}
            {(c.authorId === meId || owner) && editingId !== c.id && (
              <div className="comment-actions">
                {c.authorId === meId && <button onClick={() => { setEditingId(c.id); setEditBody(c.body); }}>Edit</button>}
                <button onClick={() => remove(c.id)}>Delete</button>
              </div>
            )}
          </div>
        </div>
      ))}
      {!loading && comments?.length === 0 && !editable && <p className="muted">No comments yet.</p>}
      <div ref={endRef} />
    </div>
  );
}
