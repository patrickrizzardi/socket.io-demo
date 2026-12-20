import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Socket } from "socket.io-client";
import {
  connect,
  joinAs,
  nextEvent,
  request,
  startLobby,
  startMatch,
  type RunningLobby,
} from "./lobbyClient.js";

let lobby: RunningLobby;
let expiringLobby: RunningLobby;
const openSockets: Socket[] = [];

async function join(username: string, targetLobby: RunningLobby = lobby): Promise<Socket> {
  const socket = await joinAs(targetLobby, username);
  openSockets.push(socket);
  return socket;
}

beforeAll(async () => {
  lobby = await startLobby();
  expiringLobby = await startLobby({ inviteTtlMs: 150 });
});

afterAll(async () => {
  for (const socket of openSockets) {
    socket.disconnect();
  }
  await lobby.app.close();
  await expiringLobby.app.close();
});

describe("join and presence", () => {
  test("High: invalid or duplicate usernames and pre-hello events are rejected", async () => {
    const stranger = await connect(lobby);
    openSockets.push(stranger);

    expect(await request(stranger, "chat:send", { to: "x", text: "hi" })).toEqual({
      ok: false,
      error: "not_joined",
    });
    expect(await request(stranger, "invite:send", { to: "x" })).toEqual({
      ok: false,
      error: "not_joined",
    });

    const invalidUsernames = ["", "a", "x".repeat(21), "has space", "dash-ed", "émile", 7, null, undefined];
    for (const invalidUsername of invalidUsernames) {
      expect(await request(stranger, "hello", { username: invalidUsername })).toEqual({
        ok: false,
        error: "invalid",
      });
    }
    expect(await request(stranger, "hello", undefined)).toEqual({ ok: false, error: "invalid" });

    const boundaryNames = ["ab", "A_9".padEnd(20, "z")];
    for (const boundaryName of boundaryNames) {
      const socket = await join(boundaryName);
      expect(socket.connected).toBe(true);
    }

    expect(await request(stranger, "hello", { username: "ab" })).toEqual({
      ok: false,
      error: "taken",
    });
  });

  test("Medium: presence, username freed on disconnect", async () => {
    const alice = await join("alice");
    const presenceOfBob = nextEvent(alice, "presence");
    const bob = await connect(lobby);
    openSockets.push(bob);
    const joined = await request(bob, "hello", { username: "bob" });
    expect(joined).toEqual({ ok: true, self: "bob", online: expect.arrayContaining(["alice"]) });
    expect(joined.online).not.toContain("bob");
    expect(await presenceOfBob).toEqual({ username: "bob", online: true });

    const presenceOfBobLeaving = nextEvent(alice, "presence");
    bob.disconnect();
    expect(await presenceOfBobLeaving).toEqual({ username: "bob", online: false });

    const bobAgain = await join("bob");
    expect(bobAgain.connected).toBe(true);
  });
});

describe("chat", () => {
  test("Medium: message reaches both sides, typing reaches recipient, rate limit drops the excess", async () => {
    const carol = await join("carol");
    const dave = await join("dave");

    const toCarol = nextEvent(carol, "chat:message");
    const toDave = nextEvent(dave, "chat:message");
    const acknowledged = await request(carol, "chat:send", { to: "dave", text: "  hello  " });
    expect(acknowledged.ok).toBe(true);
    expect(acknowledged.message).toMatchObject({ from: "carol", to: "dave", text: "hello" });
    expect((await toCarol).message).toEqual(acknowledged.message);
    expect((await toDave).message).toEqual(acknowledged.message);

    expect(await request(carol, "chat:send", { to: "dave", text: "   " })).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(await request(carol, "chat:send", { to: "nobody", text: "hi" })).toEqual({
      ok: false,
      error: "offline",
    });

    const typing = nextEvent(dave, "chat:typing");
    carol.emit("chat:typing", { to: "dave", isTyping: true });
    expect(await typing).toEqual({ from: "carol", isTyping: true });

    const burstResults = await Promise.all(
      Array.from({ length: 12 }, () => request(dave, "chat:send", { to: "carol", text: "spam" })),
    );
    const delivered = burstResults.filter((result) => result.ok).length;
    expect(delivered).toBeGreaterThan(0);
    expect(delivered).toBeLessThanOrEqual(5);
    expect(burstResults.filter((result) => !result.ok).every((result) => result.error === "rate_limited")).toBe(true);
  });
});

describe("invites", () => {
  test("Medium: refusals, decline, and accept starting a match", async () => {
    const erin = await join("erin");
    const frank = await join("frank");

    expect(await request(erin, "invite:send", { to: "erin" })).toEqual({ ok: false, error: "self" });
    expect(await request(erin, "invite:send", { to: "ghost" })).toEqual({ ok: false, error: "offline" });

    const received = nextEvent(frank, "invite:received");
    const sent = await request(erin, "invite:send", { to: "frank" });
    expect(sent.ok).toBe(true);
    expect(sent.expiresAt).toBeGreaterThan(Date.now() + 25_000);
    expect(await received).toEqual({ inviteId: sent.inviteId, from: "erin", expiresAt: sent.expiresAt });
    expect(await request(frank, "invite:send", { to: "erin" })).toEqual({
      ok: false,
      error: "pending_invite",
    });

    const declined = nextEvent(erin, "invite:declined");
    frank.emit("invite:respond", { inviteId: sent.inviteId, accept: false });
    expect(await declined).toEqual({ inviteId: sent.inviteId, by: "frank" });

    await startMatch(erin, frank, "frank");
    const grace = await join("grace");
    expect(await request(grace, "invite:send", { to: "erin" })).toEqual({ ok: false, error: "in_match" });
    expect(await request(erin, "invite:send", { to: "grace" })).toEqual({ ok: false, error: "in_match" });
  });

  test("Medium: unanswered invite expires for both sides", async () => {
    const heidi = await join("heidi", expiringLobby);
    const ivan = await join("ivan", expiringLobby);
    const expiredForHeidi = nextEvent(heidi, "invite:expired");
    const expiredForIvan = nextEvent(ivan, "invite:expired");
    const sent = await request(heidi, "invite:send", { to: "ivan" });
    expect(await expiredForHeidi).toEqual({ inviteId: sent.inviteId });
    expect(await expiredForIvan).toEqual({ inviteId: sent.inviteId });

    expect((await request(heidi, "invite:send", { to: "ivan" })).ok).toBe(true);
  });
});

describe("match", () => {
  test("High: first to 20 clicks wins and both players are freed", async () => {
    const judy = await join("judy");
    const karl = await join("karl");
    const { matchId } = await startMatch(judy, karl, "karl");

    const stateAfterFirstClick = nextEvent(karl, "match:state");
    judy.emit("match:click", { matchId });
    expect(await stateAfterFirstClick).toEqual({ matchId, scores: { judy: 1, karl: 0 } });

    const ended = nextEvent(judy, "match:ended");
    const endedForKarl = nextEvent(karl, "match:ended");
    for (let click = 0; click < 19; click += 1) {
      judy.emit("match:click", { matchId });
    }
    expect(await ended).toEqual({ matchId, reason: "won", winner: "judy" });
    expect(await endedForKarl).toEqual({ matchId, reason: "won", winner: "judy" });

    expect((await request(judy, "invite:send", { to: "karl" })).ok).toBe(true);
  });

  test("High: leaving mid-match ends it with opponent_left", async () => {
    const liam = await join("liam");
    const mona = await join("mona");
    const { matchId } = await startMatch(liam, mona, "mona");

    const ended = nextEvent(liam, "match:ended");
    mona.disconnect();
    expect(await ended).toEqual({ matchId, reason: "opponent_left" });
  });
});
