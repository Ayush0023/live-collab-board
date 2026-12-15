import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL || undefined, {
      withCredentials: true, // the httpOnly auth cookie authenticates the socket
      autoConnect: false,
      transports: ["websocket", "polling"],
    });
  }
  return socket;
}

export const getSocketId = () => (socket?.connected ? socket.id : undefined);

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
