import { z } from "zod";

import type { CompletedGameAnalysis } from "../../application/analyze-game/analyze-completed-game";
import {
  dangerMemo,
  type DangerFact,
} from "../../domain/analysis/danger-facts";
import { tacticMemo } from "../../domain/analysis/explain-miss";
import {
  observedGameMoves,
  type ObservedMove,
  type VerifiedGameDrill,
} from "../../domain/curriculum/game-drill";
import type { BoardUnitPrediction } from "../../domain/curriculum/board-unit-model";
import { unitMemo } from "../../domain/curriculum/recommend-unit";
import type { GameRecord } from "../../domain/game/types";

const observed = (gameId: string) =>
  z.custom<ObservedMove>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      "game" in value &&
      typeof value.game === "object" &&
      value.game !== null &&
      "id" in value.game &&
      value.game.id === gameId &&
      "ply" in value &&
      Number.isInteger(value.ply) &&
      "drill" in value &&
      typeof value.drill === "object" &&
      value.drill !== null &&
      "playedLine" in value &&
      Array.isArray(value.playedLine),
  );
const fact = z.custom<DangerFact>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "text" in value &&
    typeof value.text === "string",
);
const memos = z.object({
  tactic: z.array(
    z.tuple([z.string(), z.enum(["mate", "material"]).optional()]),
  ),
  unit: z.array(z.tuple([z.string(), z.string()])),
  danger: z.array(z.tuple([z.string(), z.array(fact).optional()])),
});
const prediction = z.object({
  unitId: z.string().min(1),
  probability: z.number().min(0).max(1),
});
const unitsReply = z.object({
  id: z.number().int(),
  units: z.array(prediction.nullable()),
  memos,
});
const reply = (gameId: string) =>
  z.object({
    id: z.number().int(),
    moves: z.array(observed(gameId)),
    memos,
  });

let worker: Worker | undefined;
let next = 0;
const waiting = new Map<
  number,
  { readonly gameId: string; readonly done: (moves: unknown) => void }
>();

function snapshotWorker(): Worker | undefined {
  if (worker) return worker;
  if (typeof Worker === "undefined") return undefined;
  try {
    worker = new Worker(new URL("./snapshot.worker.ts", import.meta.url), {
      type: "module",
      name: "snapshot",
    });
  } catch {
    return undefined;
  }
  worker.onmessage = (event: MessageEvent<unknown>) => {
    const id = z.object({ id: z.number().int() }).safeParse(event.data);
    if (!id.success) return;
    const pending = waiting.get(id.data.id);
    waiting.delete(id.data.id);
    pending?.done(event.data);
  };
  worker.onerror = () => {
    for (const pending of waiting.values()) pending.done(undefined);
    waiting.clear();
    worker?.terminate();
    worker = undefined;
  };
  return worker;
}

// An analysed game's moments, read in a worker so the page stays responsive;
// the readings the screens ask for come back too and prime their memos.
// Without a worker (tests) or if it fails, the moments are read here.
export async function deriveGame(
  game: GameRecord,
  analysis: CompletedGameAnalysis,
): Promise<readonly ObservedMove[]> {
  const target = snapshotWorker();
  if (!target) return observedGameMoves(game, analysis);
  const id = (next += 1);
  const data = await new Promise<unknown>((resolve) => {
    waiting.set(id, { gameId: game.id, done: resolve });
    target.postMessage({ kind: "moments", id, game, analysis });
  });
  const parsed = reply(game.id).safeParse(data);
  if (!parsed.success) return observedGameMoves(game, analysis);
  prime(parsed.data.memos);
  return parsed.data.moves;
}

function prime({ tactic, unit, danger }: z.infer<typeof memos>) {
  tacticMemo.prime(tactic.map(([key, kind]) => [key, kind] as const));
  unitMemo.prime(unit);
  dangerMemo.prime(danger.map(([fen, facts]) => [fen, facts] as const));
}

export interface UnitItem {
  readonly fens: readonly string[];
  readonly drill: VerifiedGameDrill;
  readonly known?: BoardUnitPrediction | undefined;
}

// The board model's unit for each drill, in the worker: a known prediction
// only warms the screens' readings, the rest run the model. undefined for a
// drill the model has no answer for, or when no worker is available (the
// classifier fallback in unitForDrill then applies).
export async function deriveUnits(
  items: readonly UnitItem[],
): Promise<readonly (BoardUnitPrediction | undefined)[]> {
  const target = snapshotWorker();
  if (!target || items.length === 0) return items.map(({ known }) => known);
  const id = (next += 1);
  const data = await new Promise<unknown>((resolve) => {
    waiting.set(id, { gameId: "", done: resolve });
    target.postMessage({ kind: "units", id, items });
  });
  const parsed = unitsReply.safeParse(data);
  if (!parsed.success || parsed.data.units.length !== items.length)
    return items.map(({ known }) => known);
  prime(parsed.data.memos);
  return parsed.data.units.map((unit) => unit ?? undefined);
}
