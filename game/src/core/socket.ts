/**
 * The seam of the client: everything above it works with a Socket, not with a WebSocket.
 *
 * The browser's WebSocket and Node's global WebSocket both satisfy this shape, and so
 * does the scripted double the tests drive.
 */
export type SocketLike = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

export type SocketFactory = (url: string) => SocketLike;

export const browserSocketFactory: SocketFactory = (url) => new WebSocket(url) as SocketLike;
