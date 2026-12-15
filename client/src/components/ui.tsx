import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, Info, Moon, Sun, X } from "lucide-react";
import { useToasts } from "../store/toast";
import { useTheme } from "../store/theme";
import type { User } from "../lib/types";
import { useConfirm } from "../store/confirm";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase() || "?";
}

export function Avatar({ user, size, online, title }: { user: Pick<User, "name" | "avatarColor">; size?: "sm" | "lg"; online?: boolean; title?: string }) {
  return (
    <span className={`avatar ${size ?? ""}`} style={{ background: user.avatarColor }} title={title ?? user.name} aria-label={user.name}>
      {initials(user.name)}
      {online && <span className="online" />}
    </span>
  );
}

export function AvatarStack({ users, max = 4, size }: { users: Pick<User, "id" | "name" | "avatarColor">[]; max?: number; size?: "sm" | "lg" }) {
  const shown = users.slice(0, max);
  const extra = users.length - shown.length;
  return (
    <span className="avatar-stack">
      {shown.map((u) => (
        <Avatar key={u.id} user={u} size={size} />
      ))}
      {extra > 0 && <span className={`avatar more ${size ?? ""}`}>+{extra}</span>}
    </span>
  );
}

export function LabelChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="chip" style={{ background: `${color}22`, color }}>
      <i style={{ background: color }} />
      {name}
    </span>
  );
}

export function Modal({ title, onClose, children, wide, label }: { title?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input, textarea, button:not(.icon-btn)")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={label ?? (typeof title === "string" ? title : undefined)} ref={ref}>
        {title !== undefined ? (
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        ) : (
          <button className="icon-btn" onClick={onClose} aria-label="Close" style={{ position: "absolute", right: 14, top: 14 }}>
            <X size={18} />
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`} role="status">
          {t.tone === "error" ? <AlertCircle size={18} /> : t.tone === "success" ? <CheckCircle2 size={18} /> : <Info size={18} />}
          <span style={{ flex: 1 }}>{t.text}</span>
          <button className="icon-btn sm" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button className="icon-btn" onClick={toggle} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title="Toggle theme">
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

/** Small dropdown that closes on outside click / Escape. */
export function Dropdown({ trigger, children, align = "right" }: { trigger: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div className="menu" style={align === "left" ? { left: 0, right: "auto" } : undefined}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" role="progressbar" aria-label="Loading" />;
}

export function ConfirmHost() {
  const ask = useConfirm((s) => s.ask);
  if (!ask) return null;
  const done = (ok: boolean) => {
    ask.resolve(ok);
    useConfirm.setState({ ask: null });
  };
  return (
    <Modal title={ask.title} onClose={() => done(false)}>
      {ask.body && <p className="muted" style={{ marginTop: -6 }}>{ask.body}</p>}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 18 }}>
        <button className="btn btn-ghost" onClick={() => done(false)}>Cancel</button>
        <button className={`btn ${ask.danger ? "btn-danger" : "btn-primary"}`} onClick={() => done(true)}>{ask.confirmLabel ?? "Confirm"}</button>
      </div>
    </Modal>
  );
}
