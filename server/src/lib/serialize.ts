import type { Prisma } from "@prisma/client";

export const publicUserSelect = {
  id: true,
  username: true,
  name: true,
  avatarColor: true,
} satisfies Prisma.UserSelect;

export const cardInclude = {
  labels: { select: { labelId: true } },
  assignees: { select: { userId: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.CardInclude;

type CardWithRelations = Prisma.CardGetPayload<{ include: typeof cardInclude }>;

export function serializeCard(c: CardWithRelations) {
  const { labels, assignees, _count, ...rest } = c;
  return {
    ...rest,
    labelIds: labels.map((l) => l.labelId),
    assigneeIds: assignees.map((a) => a.userId),
    commentCount: _count.comments,
  };
}
export type CardDTO = ReturnType<typeof serializeCard>;
