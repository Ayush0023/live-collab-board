import { create } from "zustand";
import { ApiError, get, post } from "../lib/api";
import { disconnectSocket } from "../lib/socket";
import type { User } from "../lib/types";

interface AuthState {
  user: User | null;
  status: "loading" | "in" | "out";
  load: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (data: { name: string; username: string; email: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  status: "loading",
  load: async () => {
    try {
      const { user } = await get<{ user: User }>("/auth/me");
      set({ user, status: "in" });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 401 || e.status === 0) set({ user: null, status: "out" });
    }
  },
  login: async (identifier, password) => {
    const { user } = await post<{ user: User }>("/auth/login", { identifier, password });
    set({ user, status: "in" });
  },
  register: async (data) => {
    const { user } = await post<{ user: User }>("/auth/register", data);
    set({ user, status: "in" });
  },
  logout: async () => {
    await post("/auth/logout").catch(() => {});
    disconnectSocket();
    set({ user: null, status: "out" });
  },
  setUser: (user) => set({ user }),
}));
