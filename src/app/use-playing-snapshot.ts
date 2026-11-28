import { z } from "zod";
import { useEffect, useRef, useState } from "react";
import type { PlayerHistory } from "../infrastructure/persistence/player-history";
import type { CompletedGameAnalysis } from "../application/analyze-game/analyze-completed-game";
import type { GameRecord } from "../domain/game/types";
import type { Result } from "../shared/result/result";
import type { ObservedMove } from "../domain/curriculum/game-drill";
import {
  buildPlayingSnapshot,
  snapshotGames,
} from "../domain/curriculum/playing-snapshot";
import { detectOnDeviceCapability } from "../infrastructure/ai/on-device-capability";
import { ANALYSIS_VERSION } from "./adaptive-profile";
import {
  deriveGame,
  deriveUnits,
} from "../infrastructure/snapshot/derive-game";
import { BOARD_UNIT_MODEL } from "../infrastructure/models/board-unit-model-asset";
import {
  boardSequence,
  type BoardUnitPrediction,
} from "../domain/curriculum/board-unit-model";

const storedPrediction = z.object({
  unitId: z.string().min(1),
  probability: z.number().min(0).max(1),
});

// The board model's answer for a line, kept on the device: a cache only.
function storedUnit(key: string): BoardUnitPrediction | undefined {
  try {
    return storedPrediction.safeParse(
      JSON.parse(localStorage.getItem(key) ?? "null"),
    ).data;
  } catch {
    return undefined;
  }
}

function storeUnit(key: string, unit: BoardUnitPrediction): void {
  try {
    localStorage.setItem(key, JSON.stringify(unit));
  } catch {
    // Storage is a cache only.
  }
}

export type SnapshotState =
  | { status: "checking" }
  | { status: "failed"; message: string }
  | {
      status: "ready";
      games: readonly GameRecord[];
      moves: readonly ObservedMove[];
      checked: number;
      failed: number;
      total: number;
      plan: ReturnType<typeof buildPlayingSnapshot>;
    };
export function usePlayingSnapshot(
  history: PlayerHistory,
  mode: "off" | "saved" | "backfill",
  revision: number,
  analysisRevision: number,
  waitForCurrent: boolean,
  analyze: (
    history: PlayerHistory,
    game: GameRecord,
  ) => Promise<Result<CompletedGameAnalysis, string>>,
) {
  const [published, setPublished] = useState<{
    history: PlayerHistory;
    revision: number;
    analysisRevision: number;
    state: SnapshotState;
  }>();
  // Completed games and their active-version analysis are immutable.
  const observations = useRef(new Map<string, readonly ObservedMove[]>());
  // Each game's moments as soon as they are read. A run cut short by a new
  // analysis or a screen change resumes from here instead of replaying every
  // game's lines again (SLO-014).
  const read = useRef(new Map<string, readonly ObservedMove[]>());
  // The inputs of the last run that finished. Switching to a screen that does
  // not need the snapshot and back keeps it instead of rebuilding it.
  const finished = useRef<
    | {
        history: PlayerHistory;
        revision: number;
        analysisRevision: number;
        backfilled: boolean;
      }
    | undefined
  >(undefined);
  useEffect(() => {
    if (mode === "off") return;
    const done = finished.current;
    if (
      done?.history === history &&
      done.revision === revision &&
      done.analysisRevision === analysisRevision &&
      (mode === "saved" || done.backfilled)
    )
      return;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted;
    const setState = (state: SnapshotState) => {
      setPublished({ history, revision, analysisRevision, state });
    };
    async function prepare() {
      const listed = await history.games.listCompleted();
      if (!isCurrent()) return;
      if (!listed.ok) {
        setState({ status: "failed", message: listed.error.message });
        return;
      }
      const games = snapshotGames(listed.value);
      const eligible = games.filter((g) => g.moves.length > 0);
      const existingMoves: ObservedMove[] = [];
      const newMoves: ObservedMove[] = [];
      const newGames: { key: string; start: number; end: number }[] = [];
      const missing: GameRecord[] = [];
      let checked = 0;
      let failed = 0;
      function publish() {
        if (!isCurrent()) return;
        const moves = existingMoves.concat(newMoves);
        setState({
          status: "ready",
          games,
          moves,
          checked,
          failed,
          total: eligible.length,
          plan: buildPlayingSnapshot(moves),
        });
      }
      const keyFor = (game: GameRecord) =>
        JSON.stringify([history.name, game.id]);
      // In the snapshot worker: the page only waits, it never computes.
      async function collect(
        game: GameRecord,
        analysis: CompletedGameAnalysis,
      ) {
        const key = keyFor(game);
        let moments = read.current.get(key);
        if (moments === undefined) {
          moments = await deriveGame(game, analysis);
          read.current.set(key, moments);
        }
        const start = newMoves.length;
        newMoves.push(...moments);
        newGames.push({ key, start, end: newMoves.length });
        checked++;
      }
      // Today shows a moment from the newest games, so those are read first
      // and published at once; the rest follow, at most once a second.
      let published = 0;
      const publishSoon = () => {
        if (published > 0 && Date.now() - published < 1_000) return;
        published = Date.now();
        publish();
      };
      const playedAt = (game: GameRecord) =>
        Date.parse(game.completedAt ?? "") || 0;
      const newestFirst = eligible.toSorted(
        (a, b) => playedAt(b) - playedAt(a),
      );
      for (const game of newestFirst) {
        const cached = observations.current.get(keyFor(game));
        if (cached !== undefined) {
          existingMoves.push(...cached);
          checked++;
          continue;
        }
        const record = await history.analyses.get(game.id, ANALYSIS_VERSION);
        if (!isCurrent()) return;
        if (!record.ok) failed++;
        else if (record.value !== null) {
          await collect(game, record.value);
          if (!isCurrent()) return;
          publishSoon();
        } else missing.push(game);
      }
      publish();
      if (mode === "backfill") {
        for (const game of missing.reverse()) {
          if (!isCurrent()) return;
          const result = await analyze(history, game);
          if (!isCurrent()) return;
          if (result.ok) await collect(game, result.value);
          else failed++;
          publish();
        }
      }
      const nano = newMoves.some(({ drill }) => drill.mateInOne)
        ? await detectOnDeviceCapability()
            .then(({ status }) => status === "available")
            .catch(() => false)
        : false;
      for (const [index, entry] of newMoves.entries()) {
        if (!entry.drill.mateInOne || !isCurrent()) continue;
        const { fen, verification } = entry.drill.exercise;
        const move = verification.principalVariation[0];
        if (!move) continue;
        const key = history.key(
          JSON.stringify(["gemini-nano-mate-motif-v1", fen, move]),
        );
        try {
          let motif = localStorage.getItem(key);
          if (motif !== "back-rank" && motif !== "other" && nano) {
            const { classifyMateMotif } =
              await import("../infrastructure/ai/mate-motif-gemini");
            motif = await classifyMateMotif(
              fen,
              move,
              "device",
              AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
            );
            if (isCurrent() && (motif === "back-rank" || motif === "other"))
              localStorage.setItem(key, motif);
          }
          if (motif === "back-rank" && isCurrent()) {
            newMoves[index] = {
              ...entry,
              drill: { ...entry.drill, backRank: true, followUps: [] },
            };
            publish();
          }
        } catch {
          // A verified mate remains playable even without a model label.
        }
      }
      // The board model's units come last, a game at a time in the worker:
      // they only refine the practice recommendation. Predictions are kept
      // on the device, so a reopened panel never runs the model again.
      for (const { start, end } of newGames) {
        if (!isCurrent()) return;
        const items = newMoves.slice(start, end).flatMap((entry, offset) => {
          if (entry.drill.mateInOne || entry.drill.backRank) return [];
          if (entry.drill.predictedUnit) return [];
          const { fen, verification } = entry.drill.exercise;
          const fens = boardSequence(fen, verification.principalVariation);
          if (!fens) return [];
          const storeKey = history.key(
            JSON.stringify([BOARD_UNIT_MODEL, fens]),
          );
          return [
            {
              index: start + offset,
              storeKey,
              fens,
              drill: entry.drill,
              known: storedUnit(storeKey),
            },
          ];
        });
        if (items.length === 0) continue;
        const units = await deriveUnits(items);
        if (!isCurrent()) return;
        for (const [at, item] of items.entries()) {
          const top = units[at];
          const entry = newMoves[item.index];
          if (!top || !entry) continue;
          if (!item.known) storeUnit(item.storeKey, top);
          newMoves[item.index] = {
            ...entry,
            drill: {
              ...entry.drill,
              predictedUnit: { ...top, model: BOARD_UNIT_MODEL },
            },
          };
        }
        publishSoon();
      }
      publish();
      if (!isCurrent()) return;
      for (const { key, start, end } of newGames)
        observations.current.set(key, newMoves.slice(start, end));
      finished.current = {
        history,
        revision,
        analysisRevision,
        backfilled: mode === "backfill" || checked === eligible.length,
      };
    }
    void prepare().catch(() => {
      if (isCurrent())
        setState({
          status: "failed",
          message:
            "Your games could not be checked. Reopen Training plan to try again.",
        });
    });
    return () => {
      controller.abort();
    };
  }, [history, mode, revision, analysisRevision, analyze]);
  if (
    published?.history !== history ||
    (waitForCurrent &&
      (published.revision !== revision ||
        published.analysisRevision !== analysisRevision))
  )
    return { status: "checking" } satisfies SnapshotState;
  return published.state;
}
