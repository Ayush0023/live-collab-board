import { useEffect, type ReactNode } from "react";
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuth } from "./store/auth";
import { AuthPage } from "./features/auth/AuthPage";
import { BoardsHome } from "./features/boards/BoardsHome";
import { BoardPage } from "./features/board/BoardPage";
import { InvitePage } from "./features/invite/InvitePage";
import { ConfirmHost, Spinner, Toaster } from "./components/ui";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1 } },
});

function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  const loc = useLocation();
  if (status === "loading") return <div className="center-page"><Spinner /></div>;
  if (status === "out") return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status);
  const loc = useLocation();
  if (status === "loading") return <div className="center-page"><Spinner /></div>;
  if (status === "in") return <Navigate to={new URLSearchParams(loc.search).get("next") || "/"} replace />;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><AuthPage mode="login" /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><AuthPage mode="register" /></GuestOnly>} />
      <Route path="/" element={<RequireAuth><BoardsHome /></RequireAuth>} />
      <Route path="/b/:boardId" element={<RequireAuth><BoardPage /></RequireAuth>} />
      <Route path="/invite/:token" element={<RequireAuth><InvitePage /></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// The preview build runs inside a sandboxed frame, where hash URLs are the safe choice.
const Router = import.meta.env.VITE_DEMO ? HashRouter : BrowserRouter;

export function App() {
  const load = useAuth((s) => s.load);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <QueryClientProvider client={queryClient}>
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AppRoutes />
      </Router>
      <Toaster />
      <ConfirmHost />
    </QueryClientProvider>
  );
}
