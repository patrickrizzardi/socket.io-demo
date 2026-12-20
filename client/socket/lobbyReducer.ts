import type { ChatMessage, MatchEndReason } from '../contract.ts';

export type Invite = { inviteId: string; peer: string; expiresAt: number };
export type MatchResult = { reason: MatchEndReason; winner: string | undefined };
export type Match = {
  matchId: string;
  players: [string, string];
  target: number;
  scores: Record<string, number>;
  result: MatchResult | null;
};
export type Notice = { id: number; text: string };

export type LobbyState = {
  connection: 'connected' | 'reconnecting';
  self: string | null;
  online: string[];
  chats: Record<string, ChatMessage[]>;
  unread: Record<string, number>;
  typing: Record<string, boolean>;
  selectedPeer: string | null;
  incoming: Invite[];
  outgoing: Invite | null;
  match: Match | null;
  notices: Notice[];
  nextNoticeId: number;
};

export type LobbyAction =
  | { type: 'connection'; connected: boolean }
  | { type: 'joined'; self: string; online: string[] }
  | { type: 'presence'; username: string; online: boolean }
  | { type: 'message'; message: ChatMessage }
  | { type: 'typing'; from: string; isTyping: boolean }
  | { type: 'selectPeer'; peer: string | null }
  | { type: 'inviteReceived'; invite: Invite }
  | { type: 'inviteSent'; invite: Invite }
  | { type: 'inviteDeclined'; inviteId: string; by: string }
  | { type: 'inviteExpired'; inviteId: string }
  | { type: 'inviteResolved'; inviteId: string }
  | { type: 'matchStart'; matchId: string; players: [string, string]; target: number }
  | { type: 'matchState'; matchId: string; scores: Record<string, number> }
  | { type: 'matchEnded'; matchId: string; reason: MatchEndReason; winner: string | undefined }
  | { type: 'matchDismissed' }
  | { type: 'notice'; text: string }
  | { type: 'noticeDismissed'; id: number };

export const initialLobbyState: LobbyState = {
  connection: 'reconnecting',
  self: null,
  online: [],
  chats: {},
  unread: {},
  typing: {},
  selectedPeer: null,
  incoming: [],
  outgoing: null,
  match: null,
  notices: [],
  nextNoticeId: 1,
};

const withNotice = (state: LobbyState, text: string): LobbyState => ({
  ...state,
  notices: [...state.notices, { id: state.nextNoticeId, text }],
  nextNoticeId: state.nextNoticeId + 1,
});

const sortedPlayers = (self: string | null, names: string[]): string[] =>
  [...new Set(names)].filter((name) => name !== self).sort((a, b) => a.localeCompare(b));

const omitKey = <Value>(record: Record<string, Value>, key: string): Record<string, Value> => {
  const copy = { ...record };
  delete copy[key];
  return copy;
};

const peerOf = (message: ChatMessage, self: string | null): string =>
  message.from === self ? message.to : message.from;

export const lobbyReducer = (state: LobbyState, action: LobbyAction): LobbyState => {
  switch (action.type) {
    case 'connection':
      return { ...state, connection: action.connected ? 'connected' : 'reconnecting' };

    case 'joined': {
      const isRestore = state.self !== null;
      const online = sortedPlayers(action.self, action.online);
      const next: LobbyState = {
        ...state,
        self: action.self,
        online,
        typing: {},
        incoming: [],
        outgoing: null,
        match: null,
      };
      return isRestore ? withNotice(next, 'Reconnected. Lobby restored.') : next;
    }

    case 'presence': {
      if (action.username === state.self) return state;
      if (action.online) {
        return { ...state, online: sortedPlayers(state.self, [...state.online, action.username]) };
      }
      const outgoingToLeaver = state.outgoing?.peer === action.username;
      return {
        ...state,
        online: state.online.filter((name) => name !== action.username),
        typing: omitKey(state.typing, action.username),
        incoming: state.incoming.filter((invite) => invite.peer !== action.username),
        outgoing: outgoingToLeaver ? null : state.outgoing,
      };
    }

    case 'message': {
      const { message } = action;
      const peer = peerOf(message, state.self);
      const history = state.chats[peer] ?? [];
      if (history.some((existing) => existing.id === message.id)) return state;
      const isIncoming = message.from !== state.self;
      const isOpen = state.selectedPeer === peer;
      return {
        ...state,
        chats: { ...state.chats, [peer]: [...history, message] },
        unread:
          isIncoming && !isOpen
            ? { ...state.unread, [peer]: (state.unread[peer] ?? 0) + 1 }
            : state.unread,
        typing: isIncoming ? { ...state.typing, [peer]: false } : state.typing,
      };
    }

    case 'typing':
      return { ...state, typing: { ...state.typing, [action.from]: action.isTyping } };

    case 'selectPeer':
      return {
        ...state,
        selectedPeer: action.peer,
        unread: action.peer === null ? state.unread : omitKey(state.unread, action.peer),
      };

    case 'inviteReceived':
      return {
        ...state,
        incoming: [
          ...state.incoming.filter((invite) => invite.inviteId !== action.invite.inviteId),
          action.invite,
        ],
      };

    case 'inviteSent':
      return { ...state, outgoing: action.invite };

    case 'inviteDeclined': {
      if (state.outgoing?.inviteId !== action.inviteId) return state;
      return withNotice({ ...state, outgoing: null }, `${action.by} declined your invite.`);
    }

    case 'inviteExpired': {
      if (state.outgoing?.inviteId === action.inviteId) {
        return withNotice(
          { ...state, outgoing: null },
          `Your invite to ${state.outgoing.peer} expired.`,
        );
      }
      const expired = state.incoming.find((invite) => invite.inviteId === action.inviteId);
      if (!expired) return state;
      return withNotice(
        { ...state, incoming: state.incoming.filter((invite) => invite !== expired) },
        `Invite from ${expired.peer} expired.`,
      );
    }

    case 'inviteResolved':
      return {
        ...state,
        incoming: state.incoming.filter((invite) => invite.inviteId !== action.inviteId),
      };

    case 'matchStart':
      return {
        ...state,
        incoming: [],
        outgoing: null,
        match: {
          matchId: action.matchId,
          players: action.players,
          target: action.target,
          scores: Object.fromEntries(action.players.map((player) => [player, 0])),
          result: null,
        },
      };

    case 'matchState':
      if (state.match?.matchId !== action.matchId) return state;
      return { ...state, match: { ...state.match, scores: action.scores } };

    case 'matchEnded':
      if (state.match?.matchId !== action.matchId) return state;
      return {
        ...state,
        match: { ...state.match, result: { reason: action.reason, winner: action.winner } },
      };

    case 'matchDismissed':
      return { ...state, match: null };

    case 'notice':
      return withNotice(state, action.text);

    case 'noticeDismissed':
      return { ...state, notices: state.notices.filter((notice) => notice.id !== action.id) };
  }
};
