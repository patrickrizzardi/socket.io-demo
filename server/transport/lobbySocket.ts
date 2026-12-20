import type { Server } from "socket.io";
import { createChatMessage, createRateLimiter } from "../modules/chat/index.js";
import { createInvites, type Invite } from "../modules/invites/index.js";
import { createMatches } from "../modules/matches/index.js";
import { createPresence } from "../modules/presence/index.js";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "./events.js";
import { failure, readField, respond } from "./payload.js";

export type LobbyServer = Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>;

export interface LobbyOptions {
  inviteTtlMs: number;
  matchTarget: number;
  chatLimitPerSecond: number;
}

const LOBBY_ROOM = "lobby";
const userRoom = (username: string) => `user:${username}`;

export function attachLobby(io: LobbyServer, options: LobbyOptions) {
  const presence = createPresence();
  const matches = createMatches(options.matchTarget);

  const notifyBothSidesExpired = (invite: Invite) => {
    io.to([userRoom(invite.from), userRoom(invite.to)]).emit("invite:expired", {
      inviteId: invite.id,
    });
  };
  const invites = createInvites(options.inviteTtlMs, notifyBothSidesExpired);

  io.on("connection", (socket) => {
    const chatLimiter = createRateLimiter(options.chatLimitPerSecond, 1000);

    socket.on("hello", (payload, acknowledge) => {
      if (socket.data.username) {
        return failure(acknowledge, "already_joined");
      }
      const joined = presence.join(readField(payload, "username"));
      if (!joined.ok) {
        return failure(acknowledge, joined.error);
      }
      const self = joined.username;
      socket.data.username = self;
      void socket.join([LOBBY_ROOM, userRoom(self)]);
      respond(acknowledge, { ok: true, self, online: presence.onlineUsernamesExcept(self) });
      socket.to(LOBBY_ROOM).emit("presence", { username: self, online: true });
    });

    socket.on("chat:send", (payload, acknowledge) => {
      const sender = socket.data.username;
      if (!sender) {
        return failure(acknowledge, "not_joined");
      }
      if (!chatLimiter.allow()) {
        return failure(acknowledge, "rate_limited");
      }
      const recipient = readField(payload, "to");
      if (typeof recipient !== "string") {
        return failure(acknowledge, "invalid");
      }
      if (recipient === sender) {
        return failure(acknowledge, "self");
      }
      if (!presence.isOnline(recipient)) {
        return failure(acknowledge, "offline");
      }
      const message = createChatMessage(sender, recipient, readField(payload, "text"));
      if (!message) {
        return failure(acknowledge, "invalid");
      }
      io.to([userRoom(sender), userRoom(recipient)]).emit("chat:message", { message });
      respond(acknowledge, { ok: true, message });
    });

    socket.on("chat:typing", (payload) => {
      const sender = socket.data.username;
      const recipient = readField(payload, "to");
      const isTyping = readField(payload, "isTyping");
      if (!sender || typeof recipient !== "string" || typeof isTyping !== "boolean") {
        return;
      }
      if (recipient !== sender && presence.isOnline(recipient)) {
        io.to(userRoom(recipient)).emit("chat:typing", { from: sender, isTyping });
      }
    });

    socket.on("invite:send", (payload, acknowledge) => {
      const sender = socket.data.username;
      if (!sender) {
        return failure(acknowledge, "not_joined");
      }
      const recipient = readField(payload, "to");
      if (typeof recipient !== "string") {
        return failure(acknowledge, "invalid");
      }
      if (recipient === sender) {
        return failure(acknowledge, "self");
      }
      if (!presence.isOnline(recipient)) {
        return failure(acknowledge, "offline");
      }
      if (matches.isInMatch(sender) || matches.isInMatch(recipient)) {
        return failure(acknowledge, "in_match");
      }
      if (invites.hasPendingBetween(sender, recipient)) {
        return failure(acknowledge, "pending_invite");
      }
      const invite = invites.send(sender, recipient);
      io.to(userRoom(recipient)).emit("invite:received", {
        inviteId: invite.id,
        from: sender,
        expiresAt: invite.expiresAt,
      });
      respond(acknowledge, { ok: true, inviteId: invite.id, expiresAt: invite.expiresAt });
    });

    socket.on("invite:respond", (payload) => {
      const responder = socket.data.username;
      const inviteId = readField(payload, "inviteId");
      const accept = readField(payload, "accept");
      if (!responder || typeof inviteId !== "string" || typeof accept !== "boolean") {
        return;
      }
      const invite = invites.find(inviteId);
      if (!invite || invite.to !== responder) {
        return;
      }
      invites.take(inviteId);
      if (!accept) {
        io.to(userRoom(invite.from)).emit("invite:declined", { inviteId, by: responder });
        return;
      }
      for (const player of [invite.from, invite.to]) {
        for (const supersededInvite of invites.takeAllInvolving(player)) {
          notifyBothSidesExpired(supersededInvite);
        }
      }
      const match = matches.start(invite.from, invite.to);
      io.to(match.players.map(userRoom)).emit("match:start", {
        matchId: match.id,
        players: match.players,
        target: match.target,
      });
    });

    socket.on("match:click", (payload) => {
      const player = socket.data.username;
      const matchId = readField(payload, "matchId");
      if (!player || typeof matchId !== "string") {
        return;
      }
      const result = matches.click(matchId, player);
      if (result.kind === "ignored") {
        return;
      }
      const matchRooms = result.match.players.map(userRoom);
      io.to(matchRooms).emit("match:state", { matchId, scores: result.scores });
      if (result.kind === "won") {
        io.to(matchRooms).emit("match:ended", {
          matchId,
          reason: "won",
          winner: result.winner,
        });
      }
    });

    socket.on("disconnect", () => {
      const leaver = socket.data.username;
      if (!leaver) {
        return;
      }
      presence.leave(leaver);
      for (const invite of invites.takeAllInvolving(leaver)) {
        notifyBothSidesExpired(invite);
      }
      const abandonedMatch = matches.leave(leaver);
      if (abandonedMatch) {
        io.to(userRoom(abandonedMatch.opponent)).emit("match:ended", {
          matchId: abandonedMatch.match.id,
          reason: "opponent_left",
        });
      }
      io.to(LOBBY_ROOM).emit("presence", { username: leaver, online: false });
    });
  });

  return {
    dispose(): void {
      invites.clear();
    },
  };
}
