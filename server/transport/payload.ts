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

export type RecipientResult =
  | { ok: true; recipient: string }
  | { ok: false; error: "invalid" | "self" | "offline" };

export function readRecipient(
  payload: unknown,
  sender: string,
  presence: { isOnline(username: string): boolean },
): RecipientResult {
  const recipient = readField(payload, "to");
  if (typeof recipient !== "string") {
    return { ok: false, error: "invalid" };
  }
  if (recipient === sender) {
    return { ok: false, error: "self" };
  }
  if (!presence.isOnline(recipient)) {
    return { ok: false, error: "offline" };
  }
  return { ok: true, recipient };
}
