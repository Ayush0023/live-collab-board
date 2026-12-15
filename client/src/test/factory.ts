import type { Card } from "../lib/types";

export function card(p: Partial<Card> = {}): Card {
  return {
    id: "c1", boardId: "b", listId: "l1", title: "Fix login bug", description: "", position: 1024, dueDate: null,
    completed: false, version: 1, createdById: "u", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
    labelIds: [], assigneeIds: [], commentCount: 0, ...p,
  };
}
