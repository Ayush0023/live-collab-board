import { useInfiniteQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { get } from "../../lib/api";
import type { Activity } from "../../lib/types";
import { activityText } from "../../lib/activityText";
import { timeAgo } from "../../lib/dates";
import { Avatar, Spinner } from "../../components/ui";
import { useBoard } from "../../store/board";

type Page = { items: Activity[]; nextCursor: string | null };

export function ActivityPanel({ boardId, onClose, onOpenCard }: { boardId: string; onClose: () => void; onOpenCard: (id: string) => void }) {
  const cards = useBoard((s) => s.cards);
  const q = useInfiniteQuery({
    queryKey: ["activity", boardId],
    queryFn: ({ pageParam }) => get<Page>(`/boards/${boardId}/activity?limit=25${pageParam ? `&cursor=${pageParam}` : ""}`),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const fresh = Date.now() - 4000;
  return (
    <aside className="side-panel glass" aria-label="Activity">
      <header>
        <h3>Activity</h3>
        <button className="icon-btn sm" onClick={onClose} aria-label="Close activity"><X size={16} /></button>
      </header>
      <div className="feed">
        {q.isLoading && <div style={{ display: "grid", placeItems: "center", padding: 30 }}><Spinner /></div>}
        {items.map((a) => (
          <div key={a.id} className={`feed-item ${new Date(a.createdAt).getTime() > fresh ? "new" : ""}`}>
            <Avatar user={a.actor} size="sm" />
            <div>
              <b>{a.actor.name}</b>{" "}
              {a.cardId && cards[a.cardId] ? (
                <a href="#" onClick={(e) => { e.preventDefault(); onOpenCard(a.cardId!); }} style={{ color: "inherit" }}>{activityText(a)}</a>
              ) : (
                activityText(a)
              )}
              <time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time>
            </div>
          </div>
        ))}
        {!q.isLoading && items.length === 0 && <p className="muted" style={{ padding: 12 }}>Nothing yet. Changes show up here live.</p>}
        {q.hasNextPage && (
          <button className="btn btn-ghost btn-sm" style={{ width: "100%", marginTop: 8 }} onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
            {q.isFetchingNextPage ? "Loading…" : "Load older"}
          </button>
        )}
      </div>
    </aside>
  );
}
