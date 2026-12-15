import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlignLeft, CalendarDays, CheckCircle2, MessageSquare } from "lucide-react";
import type { Card, Label, Member, PresenceUser } from "../../lib/types";
import { dueState, shortDate } from "../../lib/dates";
import { AvatarStack, LabelChip } from "../../components/ui";

interface Props {
  card: Card;
  labels: Record<string, Label>;
  members: Record<string, Member>;
  watchers?: PresenceUser[];
  onOpen?: (id: string) => void;
  overlay?: boolean;
  ghost?: boolean;
  readonly?: boolean;
}

export const CardView = memo(function CardView({ card, labels, members, watchers = [], onOpen, overlay, ghost, readonly }: Props) {
  const ds = dueState(card.dueDate, card.completed);
  const assignees = card.assigneeIds.map((id) => members[id]).filter(Boolean);
  const cls = ["card", card.completed && "done", card.pending && "pending", overlay && "overlay", ghost && "ghost", readonly && "readonly", watchers.length && "watched"]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={cls}
      style={watchers.length ? ({ ["--watch" as string]: watchers[0].avatarColor } as React.CSSProperties) : undefined}
      onClick={() => !card.pending && onOpen?.(card.id)}
      onKeyDown={(e) => e.key === "Enter" && !card.pending && onOpen?.(card.id)}
      data-testid="card"
    >
      {watchers.length > 0 && <span className="watching">{watchers[0].name.split(" ")[0]}{watchers.length > 1 ? ` +${watchers.length - 1}` : ""} viewing</span>}
      {card.labelIds.length > 0 && (
        <div className="card-labels">
          {card.labelIds.map((id) => labels[id] && <LabelChip key={id} name={labels[id].name} color={labels[id].color} />)}
        </div>
      )}
      <div className="card-title">{card.title}</div>
      {(ds || card.description || card.commentCount > 0 || assignees.length > 0) && (
        <div className="card-meta">
          {ds && (
            <span className={`due ${ds}`} title={ds === "overdue" ? "Overdue" : "Due date"}>
              {ds === "done" ? <CheckCircle2 size={12} /> : <CalendarDays size={12} />} {shortDate(card.dueDate!)}
            </span>
          )}
          {card.description && <span title="Has description"><AlignLeft size={13} /></span>}
          {card.commentCount > 0 && <span title="Comments"><MessageSquare size={13} /> {card.commentCount}</span>}
          {assignees.length > 0 && <AvatarStack users={assignees} size="sm" max={3} />}
        </div>
      )}
    </div>
  );
});

export function SortableCard(props: Props & { disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.card.id,
    data: { type: "card", listId: props.card.listId },
    disabled: props.disabled || props.card.pending,
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      aria-label={`Card: ${props.card.title}`}
    >
      <CardView {...props} ghost={isDragging} />
    </div>
  );
}
