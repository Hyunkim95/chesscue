import type { Move } from "chess.js";

import type { LineCheck } from "../../application/run-moment/check-line";
import type { LineSplitter } from "../../application/run-moment/read-line";
import type { BoardArrow } from "../../domain/analysis/board-move-cues";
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

// Where the line broke. Rook names his own reply, never the move the player
// is looking for: a broken first or later move of the player's is only
// called weaker.
export function lineBreaks(
  check: Extract<LineCheck, { kind: "breaks" }>,
  moves: readonly Pick<Move, "san">[],
): string {
  const said = moves[check.ply]?.san ?? "that move";
  if (check.side === "reply")
    return `You expected ${said}. I’d play ${check.engineSan} instead.`;
  return check.ply === 0
    ? `I don’t think ${said} works here. Try another line.`
    : `Your line holds until ${said}. Something stronger is there.`;
}
