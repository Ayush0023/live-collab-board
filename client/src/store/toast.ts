import { create } from "zustand";

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "success" | "error";
}
interface ToastState {
  toasts: Toast[];
  push: (text: string, tone?: Toast["tone"]) => void;
  dismiss: (id: number) => void;
}
let n = 0;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (text, tone = "info") => {
    const id = ++n;
    set({ toasts: [...get().toasts.slice(-3), { id, text, tone }] });
    setTimeout(() => get().dismiss(id), 3500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));
export const toast = (text: string, tone?: Toast["tone"]) => useToasts.getState().push(text, tone);
