import type { Activity } from "./types";

const s = (v: unknown) => (typeof v === "string" ? v : "");

/** Turns an activity row into a short sentence (actor name is shown separately). */
export function activityText(a: Activity): string {
  const d = a.data ?? {};
  switch (a.type) {
    case "board.created": return `created this board`;
    case "board.updated": return `updated board settings`;
    case "list.created": return `added list "${s(d.title)}"`;
    case "list.renamed": return `renamed list "${s(d.from)}" to "${s(d.to)}"`;
    case "list.moved": return `reordered list "${s(d.title)}"`;
    case "list.deleted": return `deleted list "${s(d.title)}"`;
    case "card.created": return `added "${s(d.title)}"`;
    case "card.updated": return `edited "${s(d.title)}"`;
    case "card.moved": return `moved "${s(d.title)}" from ${s(d.from)} to ${s(d.to)}`;
    case "card.deleted": return `deleted "${s(d.title)}"`;
    case "card.completed": return `completed "${s(d.title)}"`;
    case "card.reopened": return `reopened "${s(d.title)}"`;
    case "comment.added": return `commented on "${s(d.title)}"`;
    case "member.joined": return d.via === "invite" ? `joined the board` : `added ${s(d.name)}`;
    case "member.role_changed": return `made ${s(d.name)} a ${s(d.role).toLowerCase()}`;
    case "member.removed": return `removed ${s(d.name)}`;
    case "member.left": return `left the board`;
    default: return a.type;
  }
}
