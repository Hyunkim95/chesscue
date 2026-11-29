import { Chess } from "chess.js";

import { REVIEW_MOVE_TOLERANCE_CP } from "../../domain/analysis/review-training";
import { err, ok, type Result } from "../../shared/result/result";
import type {
  AnalysisCandidate,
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
      readonly bestCp: number;
      // An opponent reply to the player's actual move, when the search found one.
      readonly refutation?:
        | (Pick<AnalysisCandidate, "uci" | "evaluationCpFromSideToMove"> & {
            readonly san: string;
          })
        | undefined;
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

function play(board: Chess, uci: string) {
  try {
    return board.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}),
    });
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
    if (!play(board, uci))
      return err({
        code: "no-analysis",
        message: `${uci} is not legal in the line.`,
      });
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
      if (!agrees) {
        const side = ply % 2 === 0 ? "own" : "reply";
        let refutation: Extract<LineCheck, { kind: "breaks" }>["refutation"];
        if (side === "own" && !board.isGameOver()) {
          const response = await analyze(board.fen(), 1, signal);
          if (!response.ok && response.error.code === "cancelled")
            return response;
          const candidate = response.ok
            ? response.value.candidates[0]
            : undefined;
          const move = candidate ? play(board, candidate.uci) : undefined;
          if (candidate && move)
            refutation = {
              uci: candidate.uci,
              san: move.san,
              evaluationCpFromSideToMove: candidate.evaluationCpFromSideToMove,
            };
        }
        return ok({
          kind: "breaks",
          ply,
          side,
          fen,
          engineUci: top.uci,
          engineSan: play(new Chess(fen), top.uci)?.san ?? top.uci,
          bestCp: top.evaluationCpFromSideToMove,
          refutation,
        });
      }
    }
  }
  return ok({ kind: "holds" });
}
