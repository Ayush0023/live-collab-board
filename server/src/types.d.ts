import "express";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      /** socket.io id of the browser tab that sent this request, so we don't echo events back to it */
      socketId?: string;
    }
  }
}
export {};
