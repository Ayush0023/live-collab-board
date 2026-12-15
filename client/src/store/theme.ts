import { create } from "zustand";

type Theme = "dark" | "light";
const initial = (): Theme => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

export const useTheme = create<{ theme: Theme; toggle: () => void }>((set, get) => ({
  theme: initial(),
  toggle: () => {
    const theme: Theme = get().theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("lcb-theme", theme);
    } catch {
      /* private mode */
    }
    set({ theme });
  },
}));
