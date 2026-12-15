export type DueState = "done" | "overdue" | "today" | "soon" | "later";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function dueState(due: string | null, completed: boolean, now = new Date()): DueState | null {
  if (!due) return null;
  if (completed) return "done";
  const d = startOfDay(new Date(due)).getTime();
  const today = startOfDay(now).getTime();
  if (d < today) return "overdue";
  if (d === today) return "today";
  if (d - today <= 2 * 864e5) return "soon";
  return "later";
}

export function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return shortDate(iso);
}

/** yyyy-mm-dd in local time for <input type=date> */
export function toDateInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Local end-of-day for a picked date, as ISO */
export function fromDateInput(v: string) {
  if (!v) return null;
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 0).toISOString();
}
