const USERNAME_PATTERN = /^[A-Za-z0-9_]{2,20}$/;

export type JoinResult =
  | { ok: true; username: string }
  | { ok: false; error: "invalid" | "taken" };

export function createPresence() {
  const connectedUsernames = new Set<string>();

  return {
    join(requestedUsername: unknown): JoinResult {
      if (typeof requestedUsername !== "string" || !USERNAME_PATTERN.test(requestedUsername)) {
        return { ok: false, error: "invalid" };
      }
      if (connectedUsernames.has(requestedUsername)) {
        return { ok: false, error: "taken" };
      }
      connectedUsernames.add(requestedUsername);
      return { ok: true, username: requestedUsername };
    },
    leave(username: string): void {
      connectedUsernames.delete(username);
    },
    isOnline(username: string): boolean {
      return connectedUsernames.has(username);
    },
    onlineUsernamesExcept(excludedUsername: string): string[] {
      return [...connectedUsernames].filter((username) => username !== excludedUsername);
    },
  };
}

export type Presence = ReturnType<typeof createPresence>;
