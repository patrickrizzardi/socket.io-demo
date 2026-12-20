export const USERNAME_PATTERN = /^[A-Za-z0-9_]{2,20}$/;
export const INVITE_LIFETIME_SECONDS = 30;

export type ChatMessage = { id: string; from: string; to: string; text: string; at: number };

export type HelloError = 'taken' | 'invalid';
export type ServerErrorCode =
  | 'invalid'
  | 'taken'
  | 'not_joined'
  | 'offline'
  | 'self'
  | 'in_match'
  | 'pending_invite'
  | 'rate_limited'
  | 'already_joined';
export type HelloAck =
  { ok: true; self: string; online: string[] } | { ok: false; error: HelloError };
export type ClientErrorCode = ServerErrorCode | 'no_answer';

export type ChatSendAck =
  { ok: true; message: ChatMessage } | { ok: false; error: ClientErrorCode };
export type InviteSendAck =
  | { ok: true; inviteId: string; expiresAt: number | string }
  | { ok: false; error: ClientErrorCode };

export type MatchEndReason = 'won' | 'opponent_left';

export type ClientToServerEvents = {
  hello: (payload: { username: string }, ack: (response: HelloAck) => void) => void;
  'chat:send': (
    payload: { to: string; text: string },
    ack: (response: ChatSendAck) => void,
  ) => void;
  'chat:typing': (payload: { to: string; isTyping: boolean }) => void;
  'invite:send': (payload: { to: string }, ack: (response: InviteSendAck) => void) => void;
  'invite:respond': (payload: { inviteId: string; accept: boolean }) => void;
  'match:click': (payload: { matchId: string }) => void;
};

export type ServerToClientEvents = {
  presence: (payload: { username: string; online: boolean }) => void;
  'chat:message': (payload: { message: ChatMessage }) => void;
  'chat:typing': (payload: { from: string; isTyping: boolean }) => void;
  'invite:received': (payload: {
    inviteId: string;
    from: string;
    expiresAt: number | string;
  }) => void;
  'invite:declined': (payload: { inviteId: string; by: string }) => void;
  'invite:expired': (payload: { inviteId: string }) => void;
  'match:start': (payload: { matchId: string; players: [string, string]; target: number }) => void;
  'match:state': (payload: { matchId: string; scores: Record<string, number> }) => void;
  'match:ended': (payload: { matchId: string; reason: MatchEndReason; winner?: string }) => void;
};
