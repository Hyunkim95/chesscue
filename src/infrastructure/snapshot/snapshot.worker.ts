import { z } from "zod";

import { dangerFacts, dangerMemo } from "../../domain/analysis/danger-facts";
import { tacticKind, tacticMemo } from "../../domain/analysis/explain-miss";
import {
  boardSequence,
  predictBoardUnits,
} from "../../domain/curriculum/board-unit-model";
import {
  observedGameMoves,
  type ObservedMove,
} from "../../domain/curriculum/game-drill";
import { unitForDrill, unitMemo } from "../../domain/curriculum/recommend-unit";
import type { CompletedGameAnalysis } from "../../application/analyze-game/analyze-completed-game";
import type { GameRecord } from "../../domain/game/types";
import { loadBoardUnitModel } from "../models/board-unit-model-asset";

// Reads an analysed game's moments off the main thread: the checked lines,
// the board model's unit, and the readings the screens ask for. The page
// primes its memos with what this worker learned (SLO-014).
const request = z.object({
  id: z.number().int(),
  game: z.custom<GameRecord>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      "id" in value &&
      typeof value.id === "string",
  ),
  analysis: z.custom<CompletedGameAnalysis>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      "facts" in value &&
      Array.isArray(value.facts) &&
      "moments" in value &&
      Array.isArray(value.moments),
  ),
});

async function withUnits(moves: ObservedMove[]): Promise<ObservedMove[]> {
  const model = await loadBoardUnitModel();
  if (!model) return moves;
  return moves.map((entry) => {
    if (entry.drill.mateInOne || entry.drill.backRank) return entry;
    const { fen, verification } = entry.drill.exercise;
    const fens = boardSequence(fen, verification.principalVariation);
    const top = fens ? predictBoardUnits(model, fens)[0] : undefined;
    return top
      ? {
          ...entry,
          drill: {
            ...entry.drill,
            predictedUnit: { ...top, model: model.name },
          },
        }
      : entry;
  });
}

self.onmessage = async (event: MessageEvent<unknown>) => {
  const parsed = request.safeParse(event.data);
  if (!parsed.success) return;
  const { id, game, analysis } = parsed.data;
  const moves = await withUnits(observedGameMoves(game, analysis));
  for (const { drill } of moves) {
    const { fen, verification } = drill.exercise;
    tacticKind(fen, verification.principalVariation);
    dangerFacts(fen);
    unitForDrill(drill);
  }
  self.postMessage({
    id,
    moves,
    memos: {
      tactic: tacticMemo.drain(),
      unit: unitMemo.drain(),
      danger: dangerMemo.drain(),
    },
  });
};
