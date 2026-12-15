import { create } from "zustand";

interface Ask {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
export const useConfirm = create<{ ask: Ask | null }>(() => ({ ask: null }));

/** Promise-based confirm dialog (window.confirm looks cheap and is blocked in some frames). */
export function confirmDialog(opts: Omit<Ask, "resolve">) {
  return new Promise<boolean>((resolve) => useConfirm.setState({ ask: { ...opts, resolve } }));
}
