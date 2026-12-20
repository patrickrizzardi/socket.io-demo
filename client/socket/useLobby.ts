import { useCallback, useEffect, useReducer, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ChatSendAck,
  ClientToServerEvents,
  HelloError,
  InviteSendAck,
  ServerToClientEvents,
} from '../contract.ts';
import { describeServerError } from './describeServerError.ts';
import { initialLobbyState, lobbyReducer } from './lobbyReducer.ts';

type LobbySocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type JoinFailure = HelloError | 'offline';

const ACK_TIMEOUT_MS = 8000;
const REJOIN_RETRY_DELAY_MS = 1500;
const REJOIN_MAX_ATTEMPTS = 10;
const TYPING_STALE_AFTER_MS = 5000;

const ackTimedOut = { ok: false, error: 'no_answer' } as const;

export const useLobby = () => {
  const [state, dispatch] = useReducer(lobbyReducer, initialLobbyState);
  const socketRef = useRef<LobbySocket | null>(null);
  const usernameRef = useRef<string | null>(null);
  const typingTimers = useRef<Record<string, number>>({});

  const rejoin = useCallback(async (socket: LobbySocket, username: string, attempt: number) => {
    try {
      const ack = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('hello', { username });
      if (ack.ok) {
        dispatch({ type: 'joined', self: ack.self, online: ack.online });
        return;
      }
      const serverStillHoldsOldSession = ack.error === 'taken' && attempt < REJOIN_MAX_ATTEMPTS;
      if (serverStillHoldsOldSession && socket.connected) {
        window.setTimeout(() => void rejoin(socket, username, attempt + 1), REJOIN_RETRY_DELAY_MS);
        return;
      }
      dispatch({
        type: 'notice',
        text: `Could not restore your session: ${describeServerError(ack.error)}`,
      });
    } catch {
      dispatch({ type: 'notice', text: 'Could not restore your session: no answer from server.' });
    }
  }, []);

  useEffect(() => {
    const socket: LobbySocket = io({ path: '/socket.io' });
    socketRef.current = socket;
    const timers = typingTimers.current;

    socket.on('connect', () => {
      dispatch({ type: 'connection', connected: true });
      if (usernameRef.current !== null) void rejoin(socket, usernameRef.current, 0);
    });
    socket.on('disconnect', () => dispatch({ type: 'connection', connected: false }));
    socket.on('presence', ({ username, online }) =>
      dispatch({ type: 'presence', username, online }),
    );
    socket.on('chat:message', ({ message }) => dispatch({ type: 'message', message }));
    socket.on('chat:typing', ({ from, isTyping }) => {
      window.clearTimeout(timers[from]);
      dispatch({ type: 'typing', from, isTyping });
      if (isTyping) {
        timers[from] = window.setTimeout(
          () => dispatch({ type: 'typing', from, isTyping: false }),
          TYPING_STALE_AFTER_MS,
        );
      }
    });
    socket.on('invite:received', ({ inviteId, from, expiresAt }) =>
      dispatch({
        type: 'inviteReceived',
        invite: { inviteId, peer: from, expiresAt: new Date(expiresAt).getTime() },
      }),
    );
    socket.on('invite:declined', ({ inviteId, by }) =>
      dispatch({ type: 'inviteDeclined', inviteId, by }),
    );
    socket.on('invite:expired', ({ inviteId }) => dispatch({ type: 'inviteExpired', inviteId }));
    socket.on('match:start', ({ matchId, players, target }) =>
      dispatch({ type: 'matchStart', matchId, players, target }),
    );
    socket.on('match:state', ({ matchId, scores }) =>
      dispatch({ type: 'matchState', matchId, scores }),
    );
    socket.on('match:ended', ({ matchId, reason, winner }) =>
      dispatch({ type: 'matchEnded', matchId, reason, winner }),
    );

    const reconnectWhenVisible = () => {
      if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
    };
    document.addEventListener('visibilitychange', reconnectWhenVisible);

    return () => {
      document.removeEventListener('visibilitychange', reconnectWhenVisible);
      Object.values(timers).forEach((timer) => window.clearTimeout(timer));
      socket.close();
      socketRef.current = null;
    };
  }, [rejoin]);

  const join = useCallback(async (username: string): Promise<JoinFailure | null> => {
    const socket = socketRef.current;
    if (!socket?.connected) return 'offline';
    try {
      const ack = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('hello', { username });
      if (!ack.ok) return ack.error;
      usernameRef.current = ack.self;
      dispatch({ type: 'joined', self: ack.self, online: ack.online });
      return null;
    } catch {
      return 'offline';
    }
  }, []);

  const sendMessage = useCallback(async (to: string, text: string): Promise<ChatSendAck> => {
    try {
      return await socketRef
        .current!.timeout(ACK_TIMEOUT_MS)
        .emitWithAck('chat:send', { to, text });
    } catch {
      return ackTimedOut;
    }
  }, []);

  const setTyping = useCallback((to: string, isTyping: boolean) => {
    socketRef.current?.emit('chat:typing', { to, isTyping });
  }, []);

  const sendInvite = useCallback(async (to: string) => {
    let ack: InviteSendAck;
    try {
      ack = await socketRef.current!.timeout(ACK_TIMEOUT_MS).emitWithAck('invite:send', { to });
    } catch {
      ack = ackTimedOut;
    }
    if (ack.ok) {
      dispatch({
        type: 'inviteSent',
        invite: { inviteId: ack.inviteId, peer: to, expiresAt: new Date(ack.expiresAt).getTime() },
      });
    } else {
      dispatch({ type: 'notice', text: describeServerError(ack.error) });
    }
  }, []);

  const respondToInvite = useCallback((inviteId: string, accept: boolean) => {
    socketRef.current?.emit('invite:respond', { inviteId, accept });
    dispatch({ type: 'inviteResolved', inviteId });
  }, []);

  const clickInMatch = useCallback((matchId: string) => {
    socketRef.current?.emit('match:click', { matchId });
  }, []);

  return {
    state,
    join,
    sendMessage,
    setTyping,
    sendInvite,
    respondToInvite,
    clickInMatch,
    selectPeer: useCallback((peer: string | null) => dispatch({ type: 'selectPeer', peer }), []),
    leaveMatch: useCallback(() => dispatch({ type: 'matchDismissed' }), []),
    dismissNotice: useCallback((id: number) => dispatch({ type: 'noticeDismissed', id }), []),
  };
};

export type Lobby = ReturnType<typeof useLobby>;
