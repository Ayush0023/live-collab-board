import { useEffect, useState } from "react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { getSocket } from "../lib/socket";
import { useBoard } from "../store/board";
import { toast } from "../store/toast";
import { useAuth } from "../store/auth";
import type { Activity, Board, Card, Comment, Label, List, Member, PresenceUser } from "../lib/types";

export type Connection = "connecting" | "live" | "offline";
type ActivityPage = { items: Activity[]; nextCursor: string | null };

/** Joins the board's room and wires every server event into the store / query cache. */
export function useBoardRealtime(boardId: string | undefined) {
  const [connection, setConnection] = useState<Connection>("connecting");
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!boardId) return;
    const s = getSocket();
    const st = useBoard.getState;

    const join = () =>
      s.emit("board:join", boardId, (r: { ok: boolean; users?: PresenceUser[] }) => {
        if (r.ok) {
          setConnection("live");
          st().setPresence(r.users ?? []);
        }
      });
    let firstConnect = true;
    const onConnect = () => {
      join();
      // After a drop we may have missed events: quietly re-fetch the board.
      if (!firstConnect) st().load(boardId, true);
      firstConnect = false;
    };
    const onDisconnect = () => setConnection("offline");

    const handlers: Record<string, (p: never) => void> = {
      "card:upserted": (c: Card) => st().applyCard(c),
      "card:moved": (c: Card) => st().applyCard(c),
      "card:deleted": (p: { id: string }) => st().applyCardDeleted(p.id),
      "list:upserted": (l: List) => st().applyList(l),
      "list:deleted": (p: { id: string }) => st().applyListDeleted(p.id),
      "label:upserted": (l: Label) => st().applyLabel(l),
      "label:deleted": (p: { id: string }) => st().applyLabelDeleted(p.id),
      "member:added": (m: Member) => st().applyMember(m),
      "member:updated": (m: Member) => {
        st().applyMember(m);
        if (m.id === useAuth.getState().user?.id) st().load(boardId, true); // my role changed
      },
      "member:removed": (p: { userId: string }) => st().applyMemberRemoved(p.userId),
      "board:updated": (b: Board) => st().applyBoard(b),
      "board:deleted": () => {
        toast("This board was deleted by its owner", "error");
        navigate("/");
      },
      "board:removed": () => {
        toast("You were removed from this board", "error");
        st().setGone();
      },
      "presence:update": (p: { boardId: string; users: PresenceUser[] }) => {
        if (p.boardId === boardId) st().setPresence(p.users);
      },
      "comment:upserted": (c: Comment) => {
        qc.setQueryData<{ card: Card; comments: Comment[] }>(["card", c.cardId], (old) =>
          old ? { ...old, comments: old.comments.some((x) => x.id === c.id) ? old.comments.map((x) => (x.id === c.id ? c : x)) : [...old.comments, c] } : old,
        );
      },
      "comment:deleted": (p: { id: string; cardId: string }) => {
        qc.setQueryData<{ card: Card; comments: Comment[] }>(["card", p.cardId], (old) =>
          old ? { ...old, comments: old.comments.filter((x) => x.id !== p.id) } : old,
        );
      },
      "activity:new": (a: Activity) => {
        qc.setQueryData<InfiniteData<ActivityPage>>(["activity", boardId], (old) =>
          old ? { ...old, pages: [{ ...old.pages[0], items: [a, ...old.pages[0].items.filter((x) => x.id !== a.id)] }, ...old.pages.slice(1)] } : old,
        );
        if (a.cardId) qc.invalidateQueries({ queryKey: ["card-activity", a.cardId] });
      },
    };

    for (const [ev, fn] of Object.entries(handlers)) s.on(ev, fn as (...a: unknown[]) => void);
    s.on("connect", onConnect);
    s.on("disconnect", onDisconnect);
    s.on("connect_error", onDisconnect);
    if (s.connected) onConnect();
    else s.connect();

    return () => {
      s.emit("board:leave");
      for (const [ev, fn] of Object.entries(handlers)) s.off(ev, fn as (...a: unknown[]) => void);
      s.off("connect", onConnect);
      s.off("disconnect", onDisconnect);
      s.off("connect_error", onDisconnect);
    };
  }, [boardId, qc, navigate]);

  return connection;
}

/** Tell others which card I'm looking at. */
export function focusCard(cardId: string | null) {
  const s = getSocket();
  if (s.connected) s.emit("card:focus", cardId);
}
