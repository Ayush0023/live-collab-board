import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, get, post } from "../../lib/api";
import type { Role, User } from "../../lib/types";
import { toast } from "../../store/toast";
import { Avatar, Spinner } from "../../components/ui";

interface InvitePreview {
  role: Role;
  board: { id: string; title: string; color: string; memberCount: number };
  invitedBy: User;
}

export function InvitePage() {
  const { token = "" } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [joining, setJoining] = useState(false);
  const { data, error, isLoading } = useQuery({
    queryKey: ["invite", token],
    queryFn: () => get<{ invite: InvitePreview }>(`/invites/${token}`),
    retry: false,
  });

  const accept = async () => {
    setJoining(true);
    try {
      const r = await post<{ boardId: string; alreadyMember: boolean }>(`/invites/${token}/accept`);
      qc.invalidateQueries({ queryKey: ["boards"] });
      toast(r.alreadyMember ? "You're already on this board" : "Welcome to the board!", "success");
      nav(`/b/${r.boardId}`, { replace: true });
    } catch (e) {
      toast((e as Error).message, "error");
      setJoining(false);
    }
  };

  const inv = data?.invite;
  const msg =
    error instanceof ApiError && error.status === 410
      ? error.message
      : error
        ? "This invite link doesn't work any more. Ask the board owner for a new one."
        : null;

  return (
    <main className="center-page">
      <div className="invite-card glass">
        {isLoading && <Spinner />}
        {msg && (
          <>
            <h2>Link not valid</h2>
            <p className="muted">{msg}</p>
            <Link className="btn btn-ghost" to="/">Go to your boards</Link>
          </>
        )}
        {inv && (
          <>
            <div className="big-dot" style={{ ["--tile" as string]: inv.board.color }} />
            <p className="muted" style={{ margin: 0, display: "flex", gap: 8, justifyContent: "center", alignItems: "center" }}>
              <Avatar user={inv.invitedBy} size="sm" /> {inv.invitedBy.name} invited you to
            </p>
            <h2 style={{ margin: "8px 0 4px" }}>{inv.board.title}</h2>
            <p className="muted">
              {inv.board.memberCount} {inv.board.memberCount === 1 ? "member" : "members"} · you'll join as {inv.role === "VIEWER" ? "a viewer" : "a member"}
            </p>
            <button className="btn btn-primary" style={{ width: "100%", marginTop: 12 }} disabled={joining} onClick={accept}>
              {joining ? "Joining…" : "Join board"}
            </button>
            <Link to="/" className="muted" style={{ display: "inline-block", marginTop: 14, fontSize: 14 }}>Not now</Link>
          </>
        )}
      </div>
    </main>
  );
}
