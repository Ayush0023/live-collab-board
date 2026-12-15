import type { Card } from "./types";
import { dueState } from "./dates";

export interface Filters {
  q: string;
  labelIds: string[];
  assigneeIds: string[];
  due: "" | "overdue" | "week" | "none";
}
export const emptyFilters: Filters = { q: "", labelIds: [], assigneeIds: [], due: "" };

export const isFiltering = (f: Filters) => !!(f.q.trim() || f.labelIds.length || f.assigneeIds.length || f.due);

export function matches(card: Card, f: Filters, now = new Date()) {
  const q = f.q.trim().toLowerCase();
  if (q && !card.title.toLowerCase().includes(q) && !card.description.toLowerCase().includes(q)) return false;
  if (f.labelIds.length && !f.labelIds.some((id) => card.labelIds.includes(id))) return false;
  if (f.assigneeIds.length && !f.assigneeIds.some((id) => card.assigneeIds.includes(id))) return false;
  if (f.due === "none" && card.dueDate) return false;
  if (f.due === "overdue" && dueState(card.dueDate, card.completed, now) !== "overdue") return false;
  if (f.due === "week") {
    if (!card.dueDate) return false;
    const t = new Date(card.dueDate).getTime() - now.getTime();
    if (t < -864e5 || t > 7 * 864e5) return false;
  }
  return true;
}
