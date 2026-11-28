import { expect, it } from "vitest";

import { dayRecap, deriveProgress } from "../../domain/progress";
import { XP } from "../../domain/progress/types";
import { attemptXp } from "../../domain/progress/xp";
import { parseMomentAttemptRecord } from "../../infrastructure/persistence/moment-attempt-validation";
import { forkObservation } from "../../domain/progress/test-fixtures";
import { pickToday } from "../../domain/session/today";
import { momentRecord } from "./moment-record";

it("moves on after a player completes a threat spot without playing a move", () => {
  const now = new Date("2026-11-27T12:00:00Z");
  const threat = forkObservation(
    "retry",
    "2026-11-26T10:01:00Z",
    "threat-game",
  );
  const next = forkObservation("retry", "2026-11-24T10:01:00Z", "next-game");
  const record = momentRecord({
    id: "completed-threat",
    result: {
      outcome: "spotted",
      helped: false,
      attempts: [],
      explorations: 0,
    },
    source: { kind: "game", gameId: threat.game.id, ply: threat.ply },
    unitId: "hanging-piece",
    completedAt: now,
  });
  expect(record).toMatchObject({ firstMoveUci: "", outcome: "spotted" });
  expect(record).not.toHaveProperty("unitId");
  if (!record) throw new Error("Expected a completed threat spot");
  expect(
    pickToday({
      puzzles: [],
      stars: new Map(),
      moments: [next, threat],
      attempts: [record],
      alwaysServe: (moment) => moment === threat,
      now: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    }),
  ).toEqual({ kind: "new", moment: next });

  const progressInput = {
    now,
    timeZone: "UTC",
    attempts: [record],
    games: [],
    curriculum: [],
  };
  const progress = deriveProgress(progressInput);
  expect(progress.dailyGoal.done).toBe(1);
  expect(progress.stars.size).toBe(0);
  expect(progress.achievements).not.toContain("first-idea");
  expect(dayRecap(progressInput).ideasSpotted).toBe(0);
});

// "Calculate it" (owner decision, 29 November 2026): the line goes on the
// record as evidence; XP follows the outcome, so a line that held first
// time pays like Spotted and a later one like a retry.
it("keeps a Calculate puzzle's line on the record and pays by outcome", () => {
  const completedAt = new Date("2026-11-29T09:00:00Z");
  const calculation = { line: ["g5e6", "f7e6", "d2h6"], holds: true };
  const record = (outcome: "spotted" | "found-on-retry", id: string) =>
    momentRecord({
      id,
      result: {
        outcome,
        helped: outcome !== "spotted",
        explorations: 0,
        attempts: [{ uci: "g5e6", san: "Ne6+", tier: "best" as const }],
        calculation,
      },
      source: { kind: "game", gameId: id, ply: 38 },
      unitId: undefined,
      completedAt,
    });
  const first = record("spotted", "first-line");
  const later = record("found-on-retry", "later-line");
  if (!first || !later) throw new Error("Expected records");
  expect(first.calculation).toEqual(calculation);
  expect(parseMomentAttemptRecord(first)).toEqual(first);
  expect(attemptXp(first)).toBe(XP.spotted);
  expect(attemptXp(later)).toBe(XP.foundOnRetry);
  expect(
    deriveProgress({
      now: completedAt,
      timeZone: "UTC",
      attempts: [first, later],
      games: [],
      curriculum: [],
    }).xp,
  ).toBe(XP.spotted + XP.foundOnRetry);
});

it("rejects a stored spoken line that is not a list of moves", () => {
  const record = {
    schemaVersion: 1,
    id: "bad-line",
    source: { kind: "puzzle", puzzleId: "p1" },
    firstMoveUci: "g5e6",
    tiers: ["best"],
    outcome: "found-on-retry",
    helped: true,
    explorations: 0,
    completedAt: "2026-11-29T09:00:00.000Z",
  };
  expect(parseMomentAttemptRecord(record)).toEqual(record);
  expect(
    parseMomentAttemptRecord({
      ...record,
      calculation: { line: ["knight e6"], holds: true },
    }),
  ).toBeUndefined();
  expect(
    parseMomentAttemptRecord({
      ...record,
      calculation: { line: [], holds: true },
    }),
  ).toBeUndefined();
});
