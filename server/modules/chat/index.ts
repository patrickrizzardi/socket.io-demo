import { randomUUID } from "node:crypto";

const MAX_CHAT_TEXT_LENGTH = 500;

export interface ChatMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  at: number;
}

export function createChatMessage(from: string, to: string, rawText: unknown): ChatMessage | null {
  if (typeof rawText !== "string") {
    return null;
  }
  const text = rawText.trim();
  if (text.length < 1 || text.length > MAX_CHAT_TEXT_LENGTH) {
    return null;
  }
  return { id: randomUUID(), from, to, text, at: Date.now() };
}

export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  let allowedAtTimestamps: number[] = [];

  return {
    allow(): boolean {
      const currentTime = now();
      allowedAtTimestamps = allowedAtTimestamps.filter(
        (allowedAt) => currentTime - allowedAt < windowMs,
      );
      if (allowedAtTimestamps.length >= limit) {
        return false;
      }
      allowedAtTimestamps.push(currentTime);
      return true;
    },
  };
}
