import { Chess } from "chess.js";

import { REVIEW_MOVE_TOLERANCE_CP } from "../../domain/analysis/review-training";
import { err, ok, type Result } from "../../shared/result/result";
import type {
  AnalysisEngineFailure,
  PositionAnalysis,
} from "../analyze-game/analysis-engine";
import type { MomentPosition } from "./check-try";

// "Say your line" (owner decision, 29 November 2026): a line holds when
// Stockfish agrees with every move in it, the player's and the replies they
// expect. It breaks at the first move Stockfish would not play.
export type LineCheck =
  | { readonly kind: "holds" }
  | {
      readonly kind: "breaks";
      // Index in the line of the first move Stockfish disagrees with.
      readonly ply: number;
      // Whose move it was: a reply the player expected, or their own move.
      readonly side: "reply" | "own";
      // The position before that move and Stockfish's move there.
      readonly fen: string;
      readonly engineUci: string;
      readonly engineSan: string;
    }
  | { readonly kind: "too-short" };

export type Analyze = (
  fen: string,
  multiPv: number,
  signal: AbortSignal,
) => Promise<Result<PositionAnalysis, AnalysisEngineFailure>>;

// A line is the player's move, the reply they expect and their next move.
export const MIN_LINE_PLIES = 3;
// Stockfish's lines compared at each move.
const LINE_MULTI_PV = 3;

function sanOf(fen: string, uci: string): string | undefined {
  try {
    return new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}),
    }).san;
  } catch {
    return undefined;
  }
}

// Checks a line from the position, move by move. The first move must be the
// solution (or as good, within the position's tolerance); every later move
// must be one of Stockfish's top lines within the review tolerance of its
// best, so a reply the player expected is one the opponent would play.
export async function checkLine({
  position,
  line,
  analyze,
  signal,
}: {
  readonly position: MomentPosition;
  readonly line: readonly string[];
  readonly analyze: Analyze;
  readonly signal: AbortSignal;
}): Promise<Result<LineCheck, AnalysisEngineFailure>> {
  if (line.length < MIN_LINE_PLIES) return ok({ kind: "too-short" });
  const board = new Chess(position.fen);
  for (const [ply, uci] of line.entries()) {
    if (signal.aborted)
      return err({ code: "cancelled", message: "Line check cancelled." });
    const fen = board.fen();
    const followsSolution =
      position.solutionLine[ply] === uci &&
      line
        .slice(0, ply)
        .every((move, index) => position.solutionLine[index] === move);
    if (!followsSolution) {
      const analysis = await analyze(fen, LINE_MULTI_PV, signal);
      if (!analysis.ok) return analysis;
      const [top] = analysis.value.candidates;
      if (!top)
        return err({
          code: "no-analysis",
          message: "Stockfish returned no move.",
        });
      const tolerance =
        ply === 0
          ? (position.toleranceCp ?? REVIEW_MOVE_TOLERANCE_CP)
          : REVIEW_MOVE_TOLERANCE_CP;
      const said = analysis.value.candidates.find(
        (candidate) => candidate.uci === uci,
      );
      const agrees =
        said !== undefined &&
        top.evaluationCpFromSideToMove - said.evaluationCpFromSideToMove <=
          tolerance;
      if (!agrees)
        return ok({
          kind: "breaks",
          ply,
          side: ply % 2 === 0 ? "own" : "reply",
          fen,
          engineUci: top.uci,
          engineSan: sanOf(fen, top.uci) ?? top.uci,
        });
    }
    try {
      board.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}),
      });
    } catch {
      return err({
        code: "no-analysis",
        message: `${uci} is not legal in the line.`,
      });
    }
  }
  return ok({ kind: "holds" });
}
