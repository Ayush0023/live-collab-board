import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, LayoutGrid, LogOut } from "lucide-react";
import { useAuth } from "../store/auth";
import { Avatar, Dropdown, ThemeToggle } from "./ui";
import type { ReactNode } from "react";

export function TopNav({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="topnav">
      <Link to="/" className="brand">
        <img src="/logo.svg" alt="" />
        <span className="hide-sm">Collab Board</span>
      </Link>
      {children}
      <div className="spacer" />
      <ThemeToggle />
      {user && (
        <Dropdown
          trigger={(_open, toggle) => (
            <button className="btn btn-ghost btn-sm" onClick={toggle} aria-label="Account menu" style={{ paddingLeft: 4 }}>
              <Avatar user={user} size="sm" />
              <span className="hide-sm">{user.name.split(" ")[0]}</span>
              <ChevronDown size={14} />
            </button>
          )}
        >
          {(close) => (
            <>
              <div style={{ padding: "8px 10px" }}>
                <b>{user.name}</b>
                <div className="muted" style={{ fontSize: 13 }}>@{user.username}</div>
              </div>
              <div className="menu-sep" />
              <button className="menu-item" onClick={() => { close(); navigate("/"); }}>
                <LayoutGrid size={16} /> All boards
              </button>
              <button className="menu-item danger" onClick={async () => { close(); await logout(); navigate("/login"); }}>
                <LogOut size={16} /> Log out
              </button>
            </>
          )}
        </Dropdown>
      )}
    </header>
  );
}
