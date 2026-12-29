import { expect } from "bun:test";
import type { AddressInfo } from "node:net";
import { io, type Socket } from "socket.io-client";
import { createLobbyApp, type LobbyApp, type LobbyAppOptions } from "../transport/app.js";

const EVENT_TIMEOUT_MS = 5000;

export interface RunningLobby {
  app: LobbyApp;
  url: string;
}

export async function startLobby(options: Partial<LobbyAppOptions> = {}): Promise<RunningLobby> {
  const app = createLobbyApp({ isProduction: false, ...options });
  await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
  const { port } = app.httpServer.address() as AddressInfo;
  return { app, url: `http://localhost:${port}` };
}

export async function connect(lobby: RunningLobby): Promise<Socket> {
  const socket = io(lobby.url, { transports: ["websocket"], forceNew: true });
  await new Promise<void>((resolve) => socket.on("connect", resolve));
  return socket;
}

export function request(socket: Socket, event: string, payload: unknown): Promise<any> {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

export async function expectRefusal(
  socket: Socket,
  event: string,
  payload: unknown,
  code: string,
): Promise<void> {
  expect(await request(socket, event, payload)).toEqual({ ok: false, error: code });
}

export function nextEvent(socket: Socket, event: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`no "${event}" within ${EVENT_TIMEOUT_MS} ms`)),
      EVENT_TIMEOUT_MS,
    );
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

export async function joinAs(lobby: RunningLobby, username: string): Promise<Socket> {
  const socket = await connect(lobby);
  const joined = await request(socket, "hello", { username });
  if (!joined.ok) {
    throw new Error(`hello as ${username} failed: ${joined.error}`);
  }
  return socket;
}

export async function startMatch(
  inviter: Socket,
  invitee: Socket,
  inviteeName: string,
): Promise<{ matchId: string }> {
  const received = nextEvent(invitee, "invite:received");
  const inviterStart = nextEvent(inviter, "match:start");
  const inviteeStart = nextEvent(invitee, "match:start");
  await request(inviter, "invite:send", { to: inviteeName });
  const { inviteId } = await received;
  invitee.emit("invite:respond", { inviteId, accept: true });
  const [startForInviter, startForInvitee] = await Promise.all([inviterStart, inviteeStart]);
  expect(startForInviter.matchId).toBe(startForInvitee.matchId);
  return { matchId: startForInviter.matchId };
}
