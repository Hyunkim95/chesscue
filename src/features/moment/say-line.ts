import type { Color, Move } from "chess.js";

import type { LineCheck } from "../../application/run-moment/check-line";
import type { LineSplitter } from "../../application/run-moment/read-line";
import type { BoardArrow } from "../../domain/analysis/board-move-cues";
import { isMateScore } from "../../domain/analysis/classify-experiment";
import { REVIEW_MOVE_TOLERANCE_CP } from "../../domain/analysis/review-training";
import {
  lineStoryboard,
  type StoryFrame,
} from "../../domain/analysis/line-storyboard";
import type { BoardBadge } from "../board/ChessBoard";

// "Say your line" (owner decision, 29 November 2026): what the board and
// Rook show for each step, as mocked in the approved proposal.

export const LINE_TAG = "Your line · not played";

export const CALCULATE_START =
  "Say it, type it, or play it out for both sides. Each move with its square.";

// A line played out on the board, as it grows.
export function playedOutLine(moves: readonly Pick<Move, "san">[]): string {
  return `${moves.map(({ san }) => san).join(", ")}. Keep going, or check it.`;
}

export const LINE_TOO_SHORT =
  "Say his reply and your next move too, each with its square.";

// The player's moves in jade, the replies they expect in dashed coral, each
// numbered on the square it lands on.
export function lineMarks(
  moves: readonly Pick<Move, "from" | "to" | "san">[],
): {
  readonly arrows: BoardArrow[];
  readonly badges: BoardBadge[];
} {
  const arrows: BoardArrow[] = [];
  const badges: BoardBadge[] = [];
  for (const [index, { from, to, san }] of moves.entries()) {
    const own = index % 2 === 0;
    arrows.push({ from, to, kind: own ? "preview" : "reply" });
    // A later move landing on the same square keeps the earlier number.
    if (badges.some(({ square }) => square === to)) continue;
    badges.push({
      square: to,
      text: String(index + 1),
      tone: own ? "jade" : "coral",
      label: `Move ${String(index + 1)} of your line: ${san}`,
    });
  }
  return { arrows, badges };
}

export function confirmLine(moves: readonly Pick<Move, "san">[]): string {
  return `Is this your line? ${moves.map(({ san }) => san).join(", ")}.`;
}

export function splitLabel(by: LineSplitter): string | undefined {
  return by === "code" ? undefined : `${by} split your line`;
}

export function unreadLine(part: string | undefined): string {
  return part
    ? `I couldn’t read “${part}”. Say that move with its square, like “knight e6”.`
    : "I couldn’t hear a move. Say each move with its square, like “knight e6”.";
}

export function chooseLine(part: string): string {
  return `Which move did you mean by “${part}”?`;
}

export const LINE_HOLDS = "Your line works. You saw every reply.";

// Replay the player's own prediction up to the first disagreement. Only an
// opponent move can follow it, so the replay cannot reveal the solution.
export function brokenLineFrames(
  check: Extract<LineCheck, { kind: "breaks" }>,
  moves: readonly Move[],
  learner: Color,
): readonly StoryFrame[] {
  const mistake = moves[check.ply];
  if (!mistake) return [];
  const own = check.side === "own";
  const uci = own ? check.refutation?.uci : check.engineUci;
  const [reply] = uci
    ? lineStoryboard(own ? mistake.after : check.fen, [uci], learner)
    : [];
  const frames = moves.slice(0, check.ply + 1).map(
    (move, index): StoryFrame => ({
      fen: move.after,
      moveUci: move.lan,
      by: move.color === learner ? "learner" : "rook",
      arrows: [
        {
          from: move.from,
          to: move.to,
          kind: index === check.ply ? "ghost-missed" : "preview",
        },
      ],
      outlines: [],
      control: [],
      caption:
        index === check.ply
          ? !reply && own
            ? `${move.san} is weaker here, and I couldn’t check the reply.`
            : `Your line breaks at ${move.san}.`
          : `${move.san}.`,
    }),
  );
  if (!reply) return frames;
  const missedMate =
    own &&
    check.bestCp > 0 &&
    isMateScore(check.bestCp) &&
    check.refutation !== undefined &&
    !(
      check.refutation.evaluationCpFromSideToMove < 0 &&
      isMateScore(check.refutation.evaluationCpFromSideToMove)
    );
  let caption = reply.caption;
  if (missedMate) {
    caption = `After my ${check.refutation.san}, the forced mate is gone.`;
  } else if (!own) {
    caption = `Instead, ${caption}`;
  } else if (
    check.refutation &&
    caption === `I answer ${check.refutation.san}.`
  ) {
    const after = check.refutation.evaluationCpFromSideToMove;
    if (check.bestCp + after > REVIEW_MOVE_TOLERANCE_CP)
      caption = `After my ${check.refutation.san}, your position is weaker.`;
  }
  return [...frames, { ...reply, caption }];
}
