import { createLobbyApp } from "./transport/app.js";

const DEFAULT_PORT = 3001;

const port = Number(process.env["PORT"] ?? DEFAULT_PORT);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error(`PORT must be an integer between 0 and 65535, got "${process.env["PORT"]}"`);
}

const app = createLobbyApp({ isProduction: process.env["NODE_ENV"] === "production" });

app.httpServer.listen(port, () => {
  console.log(`lobby server listening on port ${port}`);
});

for (const stopSignal of ["SIGTERM", "SIGINT"] as const) {
  process.on(stopSignal, () => {
    void app.close().then(() => process.exit(0));
  });
}
