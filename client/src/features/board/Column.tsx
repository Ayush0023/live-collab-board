import { useState } from "react";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { Card, Label, List, Member, PresenceUser } from "../../lib/types";
import { useBoard } from "../../store/board";
import { Dropdown } from "../../components/ui";
import { confirmDialog } from "../../store/confirm";
import { SortableCard } from "./CardItem";

interface Props {
  list: List;
  cards: Card[];
  labels: Record<string, Label>;
  members: Record<string, Member>;
  presence: PresenceUser[];
  editable: boolean;
  filtering: boolean;
  onOpen: (id: string) => void;
}

export function Column({ list, cards, labels, members, presence, editable, filtering, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `list:${list.id}`,
    data: { type: "list" },
    disabled: !editable,
  });
  const drop = useDroppable({ id: `col:${list.id}`, data: { type: "col", listId: list.id }, disabled: !editable });
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(list.title);
  const [adding, setAdding] = useState(false);
  const { renameList, deleteList } = useBoard.getState();

  const saveTitle = () => {
    setRenaming(false);
    const t = title.trim();
    if (t && t !== list.title) renameList(list.id, t);
    else setTitle(list.title);
  };

  return (
    <section
      ref={setNodeRef}
      className={`column glass ${isDragging ? "dragging" : ""}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-label={`List ${list.title}`}
    >
      <div className="col-head" {...attributes} {...listeners}>
        {renaming ? (
          <input
            className="input"
            value={title}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveTitle();
              if (e.key === "Escape") { setTitle(list.title); setRenaming(false); }
              e.stopPropagation();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            maxLength={60}
            aria-label="List title"
          />
        ) : (
          <h3 onDoubleClick={() => editable && setRenaming(true)}>{list.title}</h3>
        )}
        <span className="count">{cards.length}</span>
        {editable && (
          <div onPointerDown={(e) => e.stopPropagation()}>
            <Dropdown trigger={(_o, t) => <button className="icon-btn sm" onClick={t} aria-label={`${list.title} list menu`}><MoreHorizontal size={16} /></button>}>
              {(close) => (
                <>
                  <button className="menu-item" onClick={() => { close(); setAdding(true); }}><Plus size={15} /> Add card</button>
                  <button className="menu-item" onClick={() => { close(); setRenaming(true); }}><Pencil size={15} /> Rename list</button>
                  <div className="menu-sep" />
                  <button
                    className="menu-item danger"
                    onClick={async () => {
                      close();
                      const ok = await confirmDialog({
                        title: `Delete "${list.title}"?`,
                        body: `This also deletes its ${cards.length} card${cards.length === 1 ? "" : "s"} for everyone on the board.`,
                        confirmLabel: "Delete list",
                        danger: true,
                      });
                      if (ok) deleteList(list.id);
                    }}
                  >
                    <Trash2 size={15} /> Delete list
                  </button>
                </>
              )}
            </Dropdown>
          </div>
        )}
      </div>

      <div className="col-cards" ref={drop.setNodeRef}>
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((c) => (
            <SortableCard
              key={c.id}
              card={c}
              labels={labels}
              members={members}
              watchers={presence.filter((p) => p.cardId === c.id)}
              onOpen={onOpen}
              disabled={!editable}
              readonly={!editable}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && <div className="drop-hint">{filtering ? "No matching cards" : editable ? "Drop cards here" : "No cards yet"}</div>}
      </div>

      {editable && (
        <div className="col-foot">
          {adding ? <AddCard listId={list.id} onDone={() => setAdding(false)} /> : (
            <button className="add-card-btn" onClick={() => setAdding(true)}><Plus size={16} /> Add a card</button>
          )}
        </div>
      )}
    </section>
  );
}

function AddCard({ listId, onDone }: { listId: string; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const submit = () => {
    const t = title.trim();
    if (!t) return onDone();
    useBoard.getState().createCard(listId, t);
    setTitle(""); // keep the box open for the next card
  };
  return (
    <div className="composer">
      <textarea
        className="textarea"
        autoFocus
        placeholder="What needs doing? (Enter to add)"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
          if (e.key === "Escape") onDone();
        }}
        aria-label="New card title"
      />
      <div className="composer-actions">
        <button className="btn btn-primary btn-sm" onClick={submit}>Add card</button>
        <button className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

export function AddList() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const submit = () => {
    const t = title.trim();
    if (t) useBoard.getState().createList(t);
    setTitle("");
    setOpen(false);
  };
  return (
    <div className="add-list glass">
      {open ? (
        <div className="composer">
          <input className="input" autoFocus placeholder="List title" value={title} maxLength={60}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setOpen(false); }}
            aria-label="New list title" />
          <div className="composer-actions">
            <button className="btn btn-primary btn-sm" onClick={submit}>Add list</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className="add-card-btn" onClick={() => setOpen(true)}><Plus size={16} /> Add another list</button>
      )}
    </div>
  );
}
