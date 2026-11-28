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
import { deriveGame } from "../infrastructure/snapshot/derive-game";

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
      for (const game of eligible) {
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
