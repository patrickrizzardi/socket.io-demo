import type { Acknowledge } from "./events.js";

export function readField(payload: unknown, fieldName: string): unknown {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  return (payload as Record<string, unknown>)[fieldName];
}

export function readString(payload: unknown, fieldName: string): string | undefined {
  const value = readField(payload, fieldName);
  return typeof value === "string" ? value : undefined;
}

export function readBoolean(payload: unknown, fieldName: string): boolean | undefined {
  const value = readField(payload, fieldName);
  return typeof value === "boolean" ? value : undefined;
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
  const recipient = readString(payload, "to");
  if (recipient === undefined) {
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
