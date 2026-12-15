import { CalendarClock, Check, ChevronDown, Tag, User as UserIcon, X } from "lucide-react";
import type { Label, Member } from "../../lib/types";
import { isFiltering, emptyFilters, type Filters } from "../../lib/filters";
import { Avatar, Dropdown, LabelChip } from "../../components/ui";
import { ViewerNote } from "./BoardPage";

interface Props {
  filters: Filters;
  setFilters: (f: Filters) => void;
  labels: Label[];
  members: Member[];
  meId?: string;
  viewer: boolean;
}

const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
const DUE: Array<[Filters["due"], string]> = [["overdue", "Overdue"], ["week", "Due this week"], ["none", "No due date"]];

export function FilterBar({ filters: f, setFilters, labels, members, meId, viewer }: Props) {
  const mineOn = !!meId && f.assigneeIds.length === 1 && f.assigneeIds[0] === meId;
  return (
    <div className="filterbar" role="toolbar" aria-label="Filters">
      {meId && (
        <button className={`fchip ${mineOn ? "on" : ""}`} onClick={() => setFilters({ ...f, assigneeIds: mineOn ? [] : [meId] })} aria-pressed={mineOn}>
          <UserIcon size={14} /> My cards
        </button>
      )}
      <Dropdown align="left" trigger={(_o, t) => (
        <button className={`fchip ${f.labelIds.length ? "on" : ""}`} onClick={t}>
          <Tag size={14} /> Labels{f.labelIds.length ? ` · ${f.labelIds.length}` : ""} <ChevronDown size={13} />
        </button>
      )}>
        {() => labels.map((l) => (
          <button key={l.id} className="menu-item" onClick={() => setFilters({ ...f, labelIds: toggle(f.labelIds, l.id) })}>
            <LabelChip name={l.name} color={l.color} />
            {f.labelIds.includes(l.id) && <Check size={15} style={{ marginLeft: "auto", color: "var(--accent)" }} />}
          </button>
        ))}
      </Dropdown>
      <Dropdown align="left" trigger={(_o, t) => (
        <button className={`fchip ${f.assigneeIds.length && !mineOn ? "on" : ""}`} onClick={t}>
          <UserIcon size={14} /> People{f.assigneeIds.length && !mineOn ? ` · ${f.assigneeIds.length}` : ""} <ChevronDown size={13} />
        </button>
      )}>
        {() => members.map((m) => (
          <button key={m.id} className="menu-item" onClick={() => setFilters({ ...f, assigneeIds: toggle(f.assigneeIds, m.id) })}>
            <Avatar user={m} size="sm" /> {m.name}
            {f.assigneeIds.includes(m.id) && <Check size={15} style={{ marginLeft: "auto", color: "var(--accent)" }} />}
          </button>
        ))}
      </Dropdown>
      {DUE.map(([v, label]) => (
        <button key={v} className={`fchip hide-sm ${f.due === v ? "on" : ""}`} onClick={() => setFilters({ ...f, due: f.due === v ? "" : v })} aria-pressed={f.due === v}>
          <CalendarClock size={14} /> {label}
        </button>
      ))}
      {isFiltering(f) && (
        <button className="fchip" onClick={() => setFilters(emptyFilters)}><X size={14} /> Clear</button>
      )}
      {viewer && <><span className="spacer" /><ViewerNote /></>}
    </div>
  );
}
