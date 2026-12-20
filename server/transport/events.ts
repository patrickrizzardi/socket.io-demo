import type { ChatMessage } from "../modules/chat/index.js";

export type { ChatMessage };

export interface ServerToClientEvents {
  presence: (payload: { username: string; online: boolean }) => void;
  "chat:message": (payload: { message: ChatMessage }) => void;
  "chat:typing": (payload: { from: string; isTyping: boolean }) => void;
  "invite:received": (payload: { inviteId: string; from: string; expiresAt: number }) => void;
  "invite:declined": (payload: { inviteId: string; by: string }) => void;
  "invite:expired": (payload: { inviteId: string }) => void;
  "match:start": (payload: { matchId: string; players: [string, string]; target: number }) => void;
  "match:state": (payload: { matchId: string; scores: Record<string, number> }) => void;
  "match:ended": (payload: {
    matchId: string;
    reason: "won" | "opponent_left";
    winner?: string;
  }) => void;
}

export type Acknowledge = (response: unknown) => void;

export interface ClientToServerEvents {
  hello: (payload: unknown, acknowledge?: unknown) => void;
  "chat:send": (payload: unknown, acknowledge?: unknown) => void;
  "chat:typing": (payload: unknown) => void;
  "invite:send": (payload: unknown, acknowledge?: unknown) => void;
  "invite:respond": (payload: unknown) => void;
  "match:click": (payload: unknown) => void;
}

export interface SocketData {
  username?: string;
}
