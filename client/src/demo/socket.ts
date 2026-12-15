// Preview build only: a tiny stand-in for the socket.io client, wired to the in-browser demo server.
import { currentUserId, registerSocket, socketFocus, socketJoin, socketLeave, unregisterSocket } from "./server";

type Fn = (...a: unknown[]) => void;

class FakeSocket {
  id = `sock_${Math.random().toString(36).slice(2)}`;
  connected = false;
  private handlers = new Map<string, Set<Fn>>();
  on(ev: string, fn: Fn) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
    this.handlers.get(ev)!.add(fn);
    return this;
  }
  off(ev: string, fn: Fn) {
    this.handlers.get(ev)?.delete(fn);
    return this;
  }
  private fire(ev: string, ...a: unknown[]) {
    for (const fn of this.handlers.get(ev) ?? []) fn(...a);
  }
  connect() {
    const user = currentUserId();
    if (!user) return this;
    registerSocket(this.id, user, (ev, payload) => this.fire(ev, payload));
    setTimeout(() => {
      this.connected = true;
      this.fire("connect");
    }, 250);
    return this;
  }
  disconnect() {
    unregisterSocket(this.id);
    this.connected = false;
    this.fire("disconnect");
    return this;
  }
  emit(ev: string, ...args: unknown[]) {
    if (ev === "board:join") {
      const ack = args[1] as Fn | undefined;
      const r = socketJoin(this.id, args[0] as string);
      setTimeout(() => ack?.(r), 40);
    } else if (ev === "board:leave") socketLeave(this.id);
    else if (ev === "card:focus") socketFocus(this.id, (args[0] as string | null) ?? null);
    return this;
  }
}

let socket: FakeSocket | null = null;

export function getSocket() {
  if (!socket) socket = new FakeSocket();
  return socket as unknown as import("socket.io-client").Socket;
}
export const getSocketId = () => (socket?.connected ? socket.id : undefined);
export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
