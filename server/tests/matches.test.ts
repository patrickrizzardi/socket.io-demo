import { expect, test } from "bun:test";
import * as fc from "fast-check";
import { createMatches } from "../modules/matches/index.js";

test("High: match state machine awards exactly the first player to reach the target and ignores later clicks", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 30 }),
      fc.array(fc.constantFrom("first", "second", "outsider"), { maxLength: 200 }),
      (target, clickers) => {
        const matches = createMatches(target);
        const match = matches.start("first", "second");
        const expectedScores: Record<string, number> = { first: 0, second: 0 };
        let expectedWinner: string | undefined;

        for (const clicker of clickers) {
          const result = matches.click(match.id, clicker);
          if (clicker === "outsider" || expectedWinner) {
            expect(result.kind).toBe("ignored");
            continue;
          }
          expectedScores[clicker] = (expectedScores[clicker] ?? 0) + 1;
          if (expectedScores[clicker] === target) {
            expectedWinner = clicker;
            expect(result).toMatchObject({ kind: "won", winner: clicker, scores: expectedScores });
          } else {
            expect(result).toMatchObject({ kind: "progress", scores: expectedScores });
          }
        }
        expect(matches.isInMatch("first")).toBe(expectedWinner === undefined);
        expect(matches.isInMatch("second")).toBe(expectedWinner === undefined);
      },
    ),
  );
});

test("High: a player named __proto__ can still score and win", () => {
  const matches = createMatches(2);
  const match = matches.start("__proto__", "other");
  matches.click(match.id, "__proto__");
  expect(matches.click(match.id, "__proto__")).toMatchObject({ kind: "won", winner: "__proto__" });
});
