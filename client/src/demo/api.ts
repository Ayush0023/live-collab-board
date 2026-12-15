// Preview build only: same exports as src/lib/api.ts, but answered by the in-browser demo server.
import { DemoError, handle } from "./server";
import { getSocketId } from "./socket";
import "./banner";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  await wait(90 + Math.random() * 120); // feel like a network
  try {
    return (await handle(opts.method ?? (opts.body !== undefined ? "POST" : "GET"), path, opts.body, getSocketId())) as T;
  } catch (e) {
    if (e instanceof DemoError) throw new ApiError(e.status, e.message, e.code);
    throw new ApiError(500, (e as Error).message);
  }
}

export const get = <T>(p: string) => api<T>(p);
export const post = <T>(p: string, body: unknown = {}) => api<T>(p, { method: "POST", body });
export const patch = <T>(p: string, body: unknown) => api<T>(p, { method: "PATCH", body });
export const del = (p: string) => api<void>(p, { method: "DELETE" });
