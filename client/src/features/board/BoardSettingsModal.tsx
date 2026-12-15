import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { del, patch, post } from "../../lib/api";
import type { Label } from "../../lib/types";
import { useBoard, canEdit, isOwner } from "../../store/board";
import { toast } from "../../store/toast";
import { confirmDialog } from "../../store/confirm";
import { LabelChip, Modal } from "../../components/ui";
import { BOARD_COLORS } from "../boards/BoardsHome";

const LABEL_COLORS = ["#2ee6a6", "#38bdf8", "#a78bfa", "#f472b6", "#fb923c", "#facc15", "#f87171", "#94a3b8"];

export function BoardSettingsModal({ onClose }: { onClose: () => void }) {
  const board = useBoard((s) => s.board)!;
  const myRole = useBoard((s) => s.myRole);
  const owner = isOwner(myRole);
  const [title, setTitle] = useState(board.title);
  const [description, setDescription] = useState(board.description);
  const [color, setColor] = useState(board.color);
  const nav = useNavigate();
  const qc = useQueryClient();
  const dirty = title.trim() !== board.title || description.trim() !== board.description || color !== board.color;

  const save = async () => {
    if (!title.trim()) return toast("Board needs a title", "error");
    await useBoard.getState().updateBoard({ title: title.trim(), description: description.trim(), color });
    qc.invalidateQueries({ queryKey: ["boards"] });
    toast("Board saved", "success");
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete "${board.title}"?`,
      body: "Every list, card and comment on it is deleted for everyone. This can't be undone.",
      confirmLabel: "Delete board",
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/boards/${board.id}`);
      qc.invalidateQueries({ queryKey: ["boards"] });
      onClose();
      nav("/");
      toast("Board deleted");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <Modal title="Board settings" onClose={onClose}>
      <div style={{ display: "grid", gap: 14 }}>
        {owner ? (
          <>
            <label className="field"><span>Title</span>
              <input className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field"><span>Description</span>
              <textarea className="textarea" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} placeholder="What is this board for?" />
            </label>
            <div className="field"><span>Colour</span>
              <div className="swatches">
                {BOARD_COLORS.map((c) => (
                  <button key={c} className="swatch" style={{ background: c }} aria-pressed={color === c} aria-label={`Colour ${c}`} onClick={() => setColor(c)} />
                ))}
              </div>
            </div>
            <button className="btn btn-primary" disabled={!dirty} onClick={save}>Save changes</button>
          </>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Only the owner can rename or delete this board.</p>
        )}

        <LabelsEditor />

        {owner && (
          <div className="danger-zone">
            <div>
              <b>Delete board</b>
              <small className="muted" style={{ display: "block" }}>Removes it for all members.</small>
            </div>
            <button className="btn btn-danger" onClick={remove}><Trash2 size={15} /> Delete</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function LabelsEditor() {
  const labels = useBoard((s) => s.labels);
  const boardId = useBoard((s) => s.boardId)!;
  const editable = canEdit(useBoard((s) => s.myRole));
  const [name, setName] = useState("");
  const [color, setColor] = useState(LABEL_COLORS[0]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const { label } = await post<{ label: Label }>(`/boards/${boardId}/labels`, { name: name.trim(), color });
      useBoard.getState().applyLabel(label);
      setName("");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const recolor = async (l: Label, c: string) => {
    useBoard.getState().applyLabel({ ...l, color: c });
    try {
      await patch(`/labels/${l.id}`, { color: c });
    } catch (err) {
      useBoard.getState().applyLabel(l);
      toast((err as Error).message, "error");
    }
  };
  const remove = async (l: Label) => {
    const ok = await confirmDialog({ title: `Delete label "${l.name}"?`, body: "It will be taken off every card.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await del(`/labels/${l.id}`);
      useBoard.getState().applyLabelDeleted(l.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="field">
      <span>Labels</span>
      <div style={{ display: "grid", gap: 6 }}>
        {Object.values(labels).map((l) => (
          <div key={l.id} className="label-row">
            <LabelChip name={l.name} color={l.color} />
            <span style={{ flex: 1 }} />
            {editable && (
              <>
                <div className="mini-swatches">
                  {LABEL_COLORS.map((c) => (
                    <button key={c} style={{ background: c }} aria-pressed={l.color === c} aria-label={`Make ${l.name} ${c}`} onClick={() => recolor(l, c)} />
                  ))}
                </div>
                <button className="icon-btn sm" aria-label={`Delete label ${l.name}`} title="Delete label" onClick={() => remove(l)}><Trash2 size={14} /></button>
              </>
            )}
          </div>
        ))}
      </div>
      {editable && (
        <form onSubmit={add} style={{ display: "flex", gap: 8, marginTop: 6, alignItems: "center" }}>
          <input className="input" placeholder="New label" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} aria-label="New label name" />
          <div className="mini-swatches">
            {LABEL_COLORS.slice(0, 4).map((c) => (
              <button type="button" key={c} style={{ background: c }} aria-pressed={color === c} aria-label={`Colour ${c}`} onClick={() => setColor(c)} />
            ))}
          </div>
          <button className="btn btn-ghost" disabled={!name.trim()}><Plus size={15} /> Add</button>
        </form>
      )}
    </div>
  );
}
