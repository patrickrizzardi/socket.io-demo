import type { Acknowledge } from "./events.js";

export function readField(payload: unknown, fieldName: string): unknown {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  return (payload as Record<string, unknown>)[fieldName];
}

export function respond(acknowledge: unknown, response: Record<string, unknown>): void {
  if (typeof acknowledge === "function") {
    (acknowledge as Acknowledge)(response);
  }
}

export function failure(acknowledge: unknown, error: string): void {
  respond(acknowledge, { ok: false, error });
}
