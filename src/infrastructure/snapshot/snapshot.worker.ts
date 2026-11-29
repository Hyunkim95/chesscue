import { z } from "zod";

import { dangerFacts, dangerMemo } from "../../domain/analysis/danger-facts";
import { tacticKind, tacticMemo } from "../../domain/analysis/explain-miss";
import { predictBoardUnits } from "../../domain/curriculum/board-unit-model";
import {
  observedGameMoves,
  type VerifiedGameDrill,
} from "../../domain/curriculum/game-drill";
import { unitForDrill, unitMemo } from "../../domain/curriculum/recommend-unit";
import type { CompletedGameAnalysis } from "../../application/analyze-game/analyze-completed-game";
import type { GameRecord } from "../../domain/game/types";
import {
  BOARD_UNIT_MODEL,
  loadBoardUnitModel,
} from "../models/board-unit-model-asset";

// Reads analysed games off the main thread (SLO-014), in two jobs. "moments"
// is quick and lets Today show a position at once; "units" runs the board
// model, about 3.5 s a game on a slow device, afterwards. Both send back the
// readings the screens ask for, which the page primes its memos with.
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const request = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("moments"),
    id: z.number().int(),
    game: z.custom<GameRecord>(
      (value) => object(value) && typeof value.id === "string",
    ),
    analysis: z.custom<CompletedGameAnalysis>(
      (value) =>
        object(value) &&
        Array.isArray(value.facts) &&
        Array.isArray(value.moments),
    ),
  }),
  z.object({
    kind: z.literal("units"),
    id: z.number().int(),
    items: z.array(
      z.object({
        fens: z.array(z.string()).max(16),
        drill: z.custom<VerifiedGameDrill>(
          (value) => object(value) && object(value.exercise),
        ),
        // A prediction the page already had: no model run is needed.
        known: z
          .object({
            unitId: z.string().min(1),
            probability: z.number().min(0).max(1),
          })
          .optional(),
      }),
    ),
  }),
]);

const drainMemos = () => ({
  tactic: tacticMemo.drain(),
  unit: unitMemo.drain(),
  danger: dangerMemo.drain(),
});

self.onmessage = async (event: MessageEvent<unknown>) => {
  const parsed = request.safeParse(event.data);
  if (!parsed.success) return;
  const message = parsed.data;
  if (message.kind === "moments") {
    const moves = observedGameMoves(message.game, message.analysis);
    for (const { drill } of moves) {
      const { fen, verification } = drill.exercise;
      tacticKind(fen, verification.principalVariation);
      dangerFacts(fen);
      unitForDrill(drill);
    }
    self.postMessage({ id: message.id, moves, memos: drainMemos() });
    return;
  }
  const needed = message.items.some(({ known }) => known === undefined);
  const model = needed ? await loadBoardUnitModel() : undefined;
  const units = message.items.map(({ fens, drill, known }) => {
    const top =
      known ?? (model ? predictBoardUnits(model, fens)[0] : undefined);
    if (top)
      unitForDrill({
        ...drill,
        predictedUnit: { ...top, model: BOARD_UNIT_MODEL },
      });
    return top ?? null;
  });
  self.postMessage({ id: message.id, units, memos: drainMemos() });
};
