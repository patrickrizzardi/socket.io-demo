import { createServer, type Server as HttpServer, type ServerResponse } from "node:http";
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

function sendText(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { "content-type": "text/plain" });
  response.end(body);
}

export function createLobbyApp(appOptions: LobbyAppOptions): LobbyApp {
  const httpServer = createServer((request, response) => {
    if (request.method === "GET" && request.url === "/healthz") {
      sendText(response, 200, "ok");
      return;
    }
    sendText(response, 404, "not found");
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
