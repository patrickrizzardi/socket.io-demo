import { randomUUID } from "node:crypto";

export interface Match {
  id: string;
  players: [string, string];
  target: number;
}

export type ClickResult =
  | { kind: "ignored" }
  | { kind: "progress"; match: Match; scores: Record<string, number> }
  | { kind: "won"; match: Match; scores: Record<string, number>; winner: string };

interface RunningMatch extends Match {
  scores: Map<string, number>;
}

export function createMatches(target: number) {
  const runningMatchesById = new Map<string, RunningMatch>();
  const matchIdByUsername = new Map<string, string>();

  function end(match: RunningMatch): void {
    runningMatchesById.delete(match.id);
    for (const player of match.players) {
      matchIdByUsername.delete(player);
    }
  }

  return {
    isInMatch(username: string): boolean {
      return matchIdByUsername.has(username);
    },
    start(firstPlayer: string, secondPlayer: string): Match {
      const match: RunningMatch = {
        id: randomUUID(),
        players: [firstPlayer, secondPlayer],
        target,
        scores: new Map([
          [firstPlayer, 0],
          [secondPlayer, 0],
        ]),
      };
      runningMatchesById.set(match.id, match);
      matchIdByUsername.set(firstPlayer, match.id);
      matchIdByUsername.set(secondPlayer, match.id);
      return { id: match.id, players: match.players, target: match.target };
    },
    click(matchId: string, username: string): ClickResult {
      const match = runningMatchesById.get(matchId);
      if (!match || !match.players.includes(username)) {
        return { kind: "ignored" };
      }
      const score = (match.scores.get(username) ?? 0) + 1;
      match.scores.set(username, score);
      const scores = Object.fromEntries(match.scores);
      const publicMatch = { id: match.id, players: match.players, target: match.target };
      if (score >= match.target) {
        end(match);
        return { kind: "won", match: publicMatch, scores, winner: username };
      }
      return { kind: "progress", match: publicMatch, scores };
    },
    leave(username: string): { match: Match; opponent: string } | undefined {
      const matchId = matchIdByUsername.get(username);
      const match = matchId ? runningMatchesById.get(matchId) : undefined;
      if (!match) {
        return undefined;
      }
      end(match);
      const opponent = match.players.find((player) => player !== username)!;
      return { match: { id: match.id, players: match.players, target: match.target }, opponent };
    },
  };
}

export type Matches = ReturnType<typeof createMatches>;
