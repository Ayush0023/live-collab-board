export type Role = "OWNER" | "MEMBER" | "VIEWER";

export interface User {
  id: string;
  username: string;
  name: string;
  avatarColor: string;
  email?: string;
}
export interface Member extends User {
  role: Role;
  joinedAt: string;
}
export interface Board {
  id: string;
  title: string;
  description: string;
  color: string;
  ownerId: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface BoardSummary {
  id: string;
  title: string;
  description: string;
  color: string;
  archived: boolean;
  updatedAt: string;
  role: Role;
  cardCount: number;
  memberCount: number;
  members: User[];
}
export interface List {
  id: string;
  boardId: string;
  title: string;
  position: number;
}
export interface Label {
  id: string;
  boardId: string;
  name: string;
  color: string;
}
export interface Card {
  id: string;
  boardId: string;
  listId: string;
  title: string;
  description: string;
  position: number;
  dueDate: string | null;
  completed: boolean;
  version: number;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  labelIds: string[];
  assigneeIds: string[];
  commentCount: number;
  /** set on optimistic cards that the server hasn't confirmed yet */
  pending?: boolean;
}
export interface Comment {
  id: string;
  cardId: string;
  authorId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: User;
}
export interface Activity {
  id: string;
  boardId: string;
  cardId: string | null;
  type: string;
  data: Record<string, unknown>;
  createdAt: string;
  actor: User;
}
export interface PresenceUser extends User {
  cardId: string | null;
}
export interface Invite {
  id: string;
  token: string;
  role: Role;
  uses: number;
  maxUses: number | null;
  expiresAt: string | null;
  createdAt: string;
}
export interface FullBoard {
  board: Board;
  myRole: Role;
  members: Member[];
  lists: List[];
  labels: Label[];
  cards: Card[];
}
