import { randomUUID } from "node:crypto";

export interface Invite {
  id: string;
  from: string;
  to: string;
  expiresAt: number;
}

function involves(invite: Invite, username: string): boolean {
  return invite.from === username || invite.to === username;
}

export function createInvites(ttlMs: number, onExpired: (invite: Invite) => void) {
  const pendingInvites = new Map<string, { invite: Invite; timer: NodeJS.Timeout }>();

  function remove(inviteId: string): Invite | undefined {
    const entry = pendingInvites.get(inviteId);
    if (!entry) {
      return undefined;
    }
    clearTimeout(entry.timer);
    pendingInvites.delete(inviteId);
    return entry.invite;
  }

  function involving(username: string): Invite[] {
    return [...pendingInvites.values()]
      .map((entry) => entry.invite)
      .filter((invite) => involves(invite, username));
  }

  return {
    send(from: string, to: string): Invite {
      const invite: Invite = { id: randomUUID(), from, to, expiresAt: Date.now() + ttlMs };
      const timer = setTimeout(() => {
        const expiredInvite = remove(invite.id);
        if (expiredInvite) {
          onExpired(expiredInvite);
        }
      }, ttlMs);
      pendingInvites.set(invite.id, { invite, timer });
      return invite;
    },
    find(inviteId: string): Invite | undefined {
      return pendingInvites.get(inviteId)?.invite;
    },
    hasPendingBetween(firstUsername: string, secondUsername: string): boolean {
      return involving(firstUsername).some((invite) => involves(invite, secondUsername));
    },
    take: remove,
    takeAllInvolving(username: string): Invite[] {
      return involving(username).map((invite) => remove(invite.id)!);
    },
    clear(): void {
      for (const inviteId of [...pendingInvites.keys()]) {
        remove(inviteId);
      }
    },
  };
}

export type Invites = ReturnType<typeof createInvites>;
