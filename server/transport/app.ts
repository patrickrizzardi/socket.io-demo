import { createServer, type Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "./events.js";
import { attachLobby, type LobbyOptions } from "./lobbySocket.js";

export const DEV_CLIENT_ORIGIN = "http://localhost:5173";

export interface LobbyAppOptions extends Partial<LobbyOptions> {
  isProduction: boolean;
}

export interface LobbyApp {
  httpServer: HttpServer;
  close(): Promise<void>;
}

export function createLobbyApp(appOptions: LobbyAppOptions): LobbyApp {
  const httpServer = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/healthz") {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("ok");
      return;
    }
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("not found");
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents, never, SocketData>(httpServer, {
    cors: appOptions.isProduction ? undefined : { origin: DEV_CLIENT_ORIGIN },
  });

  const lobby = attachLobby(io, {
    inviteTtlMs: appOptions.inviteTtlMs ?? 30_000,
    matchTarget: appOptions.matchTarget ?? 20,
    chatLimitPerSecond: appOptions.chatLimitPerSecond ?? 5,
  });

  return {
    httpServer,
    async close() {
      lobby.dispose();
      await io.close();
    },
  };
}
