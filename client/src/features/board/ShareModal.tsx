import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Trash2, UserPlus } from "lucide-react";
import { del, get, patch, post } from "../../lib/api";
import type { Invite, Member, Role } from "../../lib/types";
import { useBoard, isOwner } from "../../store/board";
import { useAuth } from "../../store/auth";
import { toast } from "../../store/toast";
import { confirmDialog } from "../../store/confirm";
import { shortDate } from "../../lib/dates";
import { Avatar, Modal } from "../../components/ui";

const ROLE_HELP: Record<Role, string> = {
  OWNER: "Full control",
  MEMBER: "Can add and edit cards",
  VIEWER: "Can only look",
};

export function inviteUrl(token: string) {
  return import.meta.env.VITE_DEMO
    ? `${window.location.href.split("#")[0]}#/invite/${token}`
    : `${window.location.origin}/invite/${token}`;
}

export function ShareModal({ onClose }: { onClose: () => void }) {
  const myRole = useBoard((s) => s.myRole);
  const [tab, setTab] = useState<"people" | "links">("people");
  const owner = isOwner(myRole);
  return (
    <Modal title="Share board" onClose={onClose}>
      {owner && (
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "people"} onClick={() => setTab("people")}>People</button>
          <button role="tab" aria-selected={tab === "links"} onClick={() => setTab("links")}>Invite links</button>
        </div>
      )}
      {tab === "people" || !owner ? <People onClose={onClose} /> : <Links />}
    </Modal>
  );
}

function People({ onClose }: { onClose: () => void }) {
  const members = useBoard((s) => s.members);
  const boardId = useBoard((s) => s.boardId)!;
  const myRole = useBoard((s) => s.myRole);
  const presence = useBoard((s) => s.presence);
  const me = useAuth((s) => s.user);
  const owner = isOwner(myRole);
  const nav = useNavigate();
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<Role>("MEMBER");
  const [busy, setBusy] = useState(false);
  const online = new Set(presence.map((p) => p.id));
  const sorted = Object.values(members).sort((a, b) => (a.role === "OWNER" ? -1 : b.role === "OWNER" ? 1 : a.name.localeCompare(b.name)));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = username.trim().replace(/^@/, "");
    if (!u) return;
    setBusy(true);
    try {
      const { member } = await post<{ member: Member }>(`/boards/${boardId}/members`, { username: u, role });
      useBoard.getState().applyMember(member);
      setUsername("");
      toast(`${member.name} added to the board`, "success");
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const changeRole = async (m: Member, r: Role) => {
    try {
      const { member } = await patch<{ member: Member }>(`/boards/${boardId}/members/${m.id}`, { role: r });
      useBoard.getState().applyMember(member);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const remove = async (m: Member) => {
    const ok = await confirmDialog({ title: `Remove ${m.name}?`, body: "They will lose access to this board right away.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    try {
      await del(`/boards/${boardId}/members/${m.id}`);
      useBoard.getState().applyMemberRemoved(m.id);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };
  const leave = async () => {
    const ok = await confirmDialog({ title: "Leave this board?", body: "You'll need a new invite to come back.", confirmLabel: "Leave board", danger: true });
    if (!ok) return;
    try {
      await del(`/boards/${boardId}/members/me`);
      qc.invalidateQueries({ queryKey: ["boards"] });
      onClose();
      nav("/");
      toast("You left the board");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div>
      {owner && (
        <form onSubmit={add} style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <input className="input" placeholder="Add by username, e.g. neha" value={username} onChange={(e) => setUsername(e.target.value)} aria-label="Username" />
          <select className="select" style={{ width: 120 }} value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Role">
            <option value="MEMBER">Member</option>
            <option value="VIEWER">Viewer</option>
          </select>
          <button className="btn btn-primary" disabled={busy || !username.trim()}><UserPlus size={16} /> Add</button>
        </form>
      )}
      {sorted.map((m) => (
        <div className="member-row" key={m.id}>
          <Avatar user={m} online={online.has(m.id)} />
          <div className="who">
            <b>{m.name}{m.id === me?.id ? " (you)" : ""}</b>
            <small>@{m.username} · {ROLE_HELP[m.role]}</small>
          </div>
          {owner && m.role !== "OWNER" ? (
            <>
              <select className="select" value={m.role} onChange={(e) => changeRole(m, e.target.value as Role)} aria-label={`Role for ${m.name}`}>
                <option value="MEMBER">Member</option>
                <option value="VIEWER">Viewer</option>
              </select>
              <button className="icon-btn" title={`Remove ${m.name}`} aria-label={`Remove ${m.name}`} onClick={() => remove(m)}><Trash2 size={16} /></button>
            </>
          ) : (
            <span className="badge">{m.role.toLowerCase()}</span>
          )}
        </div>
      ))}
      {!owner && (
        <div style={{ marginTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <small className="muted">Only the owner can invite people.</small>
          <button className="btn btn-danger btn-sm" onClick={leave}>Leave board</button>
        </div>
      )}
    </div>
  );
}

function Links() {
  const boardId = useBoard((s) => s.boardId)!;
  const qc = useQueryClient();
  const key = ["invites", boardId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => get<{ invites: Invite[] }>(`/boards/${boardId}/invites`) });
  const [role, setRole] = useState<"MEMBER" | "VIEWER">("MEMBER");
  const [days, setDays] = useState(7);
  const [uses, setUses] = useState("");
  const [busy, setBusy] = useState(false);

  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(token));
      toast("Invite link copied", "success");
    } catch {
      toast("Couldn't copy, select the link and copy it by hand", "error");
    }
  };
  const create = async () => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { role, expiresInDays: days };
      if (uses) body.maxUses = Number(uses);
      const { invite } = await post<{ invite: Invite }>(`/boards/${boardId}/invites`, body);
      qc.setQueryData<{ invites: Invite[] }>(key, (old) => ({ invites: [invite, ...(old?.invites ?? [])] }));
      copy(invite.token);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    try {
      await del(`/boards/${boardId}/invites/${id}`);
      qc.setQueryData<{ invites: Invite[] }>(key, (old) => ({ invites: (old?.invites ?? []).filter((i) => i.id !== id) }));
      toast("Link turned off");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>Anyone with the link can join after signing in.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <label className="field"><span>Joins as</span>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as "MEMBER" | "VIEWER")}>
            <option value="MEMBER">Member</option>
            <option value="VIEWER">Viewer</option>
          </select>
        </label>
        <label className="field"><span>Expires in</span>
          <select className="select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>1 day</option>
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
          </select>
        </label>
        <label className="field"><span>Max uses</span>
          <select className="select" value={uses} onChange={(e) => setUses(e.target.value)}>
            <option value="">No limit</option>
            <option value="1">1</option>
            <option value="5">5</option>
            <option value="25">25</option>
          </select>
        </label>
      </div>
      <button className="btn btn-primary" style={{ marginTop: 12, width: "100%" }} disabled={busy} onClick={create}>
        <Link2 size={16} /> Create and copy link
      </button>
      <div style={{ marginTop: 16 }}>
        {isLoading && <div className="skeleton" style={{ height: 44 }} />}
        {data?.invites.map((i) => (
          <div className="invite-row" key={i.id}>
            <span className="badge">{i.role.toLowerCase()}</span>
            <code title={inviteUrl(i.token)}>{inviteUrl(i.token)}</code>
            <small className="muted">
              {i.uses}{i.maxUses ? `/${i.maxUses}` : ""} used{i.expiresAt ? ` · until ${shortDate(i.expiresAt)}` : ""}
            </small>
            <button className="icon-btn" title="Copy link" aria-label="Copy link" onClick={() => copy(i.token)}><Copy size={15} /></button>
            <button className="icon-btn" title="Turn off link" aria-label="Turn off link" onClick={() => revoke(i.id)}><Trash2 size={15} /></button>
          </div>
        ))}
        {data && data.invites.length === 0 && <p className="muted">No active links yet.</p>}
      </div>
    </div>
  );
}
