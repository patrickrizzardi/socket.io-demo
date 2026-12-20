import { describe, expect, test } from 'bun:test';
import {
  initialLobbyState,
  lobbyReducer,
  type LobbyAction,
  type LobbyState,
} from './lobbyReducer.ts';

const run = (actions: LobbyAction[], start: LobbyState = initialLobbyState): LobbyState =>
  actions.reduce(lobbyReducer, start);

const joinedAsAlice: LobbyAction = { type: 'joined', self: 'alice', online: ['bob', 'carol'] };
const invite = { inviteId: 'invite-1', peer: 'bob', expiresAt: 30_000 };

describe('lobbyReducer', () => {
  test('lists other players sorted, never including yourself', () => {
    const state = run([{ type: 'joined', self: 'alice', online: ['carol', 'alice', 'bob'] }]);
    expect(state.online).toEqual(['bob', 'carol']);
  });

  test('an expired outgoing invite clears it and tells the sender', () => {
    const state = run([
      joinedAsAlice,
      { type: 'inviteSent', invite },
      { type: 'inviteExpired', inviteId: 'invite-1' },
    ]);
    expect(state.outgoing).toBeNull();
    expect(state.notices.map((notice) => notice.text)).toEqual(['Your invite to bob expired.']);
  });

  test('an expired incoming invite is removed for the receiver', () => {
    const state = run([
      joinedAsAlice,
      { type: 'inviteReceived', invite },
      { type: 'inviteExpired', inviteId: 'invite-1' },
    ]);
    expect(state.incoming).toEqual([]);
    expect(state.notices.map((notice) => notice.text)).toEqual(['Invite from bob expired.']);
  });

  test('a declined invite clears the pending one and says who declined', () => {
    const state = run([
      joinedAsAlice,
      { type: 'inviteSent', invite },
      { type: 'inviteDeclined', inviteId: 'invite-1', by: 'bob' },
    ]);
    expect(state.outgoing).toBeNull();
    expect(state.notices.map((notice) => notice.text)).toEqual(['bob declined your invite.']);
  });

  test('a player going offline cancels invites involving them', () => {
    const state = run([
      joinedAsAlice,
      { type: 'inviteSent', invite },
      { type: 'inviteReceived', invite: { ...invite, inviteId: 'invite-2', peer: 'carol' } },
      { type: 'presence', username: 'bob', online: false },
      { type: 'presence', username: 'carol', online: false },
    ]);
    expect(state.outgoing).toBeNull();
    expect(state.incoming).toEqual([]);
    expect(state.online).toEqual([]);
  });

  test('messages are filed under the other player, counted unread unless that chat is open, and deduplicated', () => {
    const message = { id: 'm1', from: 'bob', to: 'alice', text: 'hi', at: 1 };
    const unreadState = run([
      joinedAsAlice,
      { type: 'message', message },
      { type: 'message', message },
    ]);
    expect(unreadState.chats['bob']).toEqual([message]);
    expect(unreadState.unread['bob']).toBe(1);

    const openState = run([
      joinedAsAlice,
      { type: 'selectPeer', peer: 'bob' },
      { type: 'message', message },
    ]);
    expect(openState.unread['bob']).toBeUndefined();

    const ownMessage = { id: 'm2', from: 'alice', to: 'bob', text: 'yo', at: 2 };
    expect(run([joinedAsAlice, { type: 'message', message: ownMessage }]).chats['bob']).toEqual([
      ownMessage,
    ]);
  });

  test('a match starts both scores at zero, follows state, shows the result and leaves', () => {
    const state = run([
      joinedAsAlice,
      { type: 'inviteReceived', invite },
      { type: 'matchStart', matchId: 'm', players: ['bob', 'alice'], target: 20 },
    ]);
    expect(state.match?.scores).toEqual({ bob: 0, alice: 0 });
    expect(state.incoming).toEqual([]);

    const scored = lobbyReducer(state, {
      type: 'matchState',
      matchId: 'm',
      scores: { bob: 3, alice: 1 },
    });
    expect(scored.match?.scores).toEqual({ bob: 3, alice: 1 });

    const ended = lobbyReducer(scored, {
      type: 'matchEnded',
      matchId: 'm',
      reason: 'opponent_left',
      winner: undefined,
    });
    expect(ended.match?.result).toEqual({ reason: 'opponent_left', winner: undefined });
    expect(lobbyReducer(ended, { type: 'matchDismissed' }).match).toBeNull();
  });

  test('events for another match are ignored', () => {
    const state = run([
      joinedAsAlice,
      { type: 'matchStart', matchId: 'm', players: ['bob', 'alice'], target: 20 },
      { type: 'matchState', matchId: 'other', scores: { bob: 9, alice: 9 } },
      { type: 'matchEnded', matchId: 'other', reason: 'won', winner: 'bob' },
    ]);
    expect(state.match?.scores).toEqual({ bob: 0, alice: 0 });
    expect(state.match?.result).toBeNull();
  });

  test('rejoining after a reconnect keeps chats and the open chat, drops stale match and invites, and says so', () => {
    const message = { id: 'm1', from: 'bob', to: 'alice', text: 'hi', at: 1 };
    const state = run([
      joinedAsAlice,
      { type: 'message', message },
      { type: 'selectPeer', peer: 'bob' },
      { type: 'inviteSent', invite },
      { type: 'matchStart', matchId: 'm', players: ['bob', 'alice'], target: 20 },
      { type: 'connection', connected: false },
      { type: 'connection', connected: true },
      { type: 'joined', self: 'alice', online: ['bob'] },
    ]);
    expect(state.chats['bob']).toEqual([message]);
    expect(state.selectedPeer).toBe('bob');
    expect(state.match).toBeNull();
    expect(state.outgoing).toBeNull();
    expect(state.connection).toBe('connected');
    expect(state.notices.map((notice) => notice.text)).toEqual(['Reconnected. Lobby restored.']);
  });
});
