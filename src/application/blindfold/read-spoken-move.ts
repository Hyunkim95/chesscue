import type { Move } from "chess.js";
import { Chess } from "chess.js";

import {
  matchesMoveDistance,
  movesInWords,
  writtenMove,
} from "../../domain/game/exploration-intent";
import type { QuestionRouter } from "../route-question/question-router";

// Who read the move: code, or a model through Firebase AI Logic hybrid
// inference (Gemini Nano on the device, Gemini Flash in the cloud).
export type MoveReader = "code" | "Gemini Nano" | "Gemini Flash";

export type SpokenMoveReading =
  | { readonly kind: "move"; readonly move: Move; readonly by: MoveReader }
  // The words fit a few legal moves; the player picks one.
  | { readonly kind: "choose"; readonly moves: readonly Move[] }
  | { readonly kind: "unread" };

const MAX_CHOICES = 3;
const PIECE_WORD =
  /\b(?:king|queen|rook|bishop|knight|pawn|castle|castles|castling)\b/i;

// A blindfold move said or typed in the player's own words (owner decision,
// 28 November 2026). Code reads notation and plain descriptions itself; only
// words code cannot read go to the hybrid reader, which may pick one of the
// legal moves and nothing else. A move is never guessed.
export async function readSpokenMove({
  text,
  fen,
  reader,
  signal,
}: {
  readonly text: string;
  readonly fen: string;
  readonly reader: QuestionRouter | undefined;
  readonly signal: AbortSignal;
}): Promise<SpokenMoveReading> {
  // "knight to f3" names a piece, so its bare square is not a pawn move:
  // words that name a piece are read as words first.
  const namesPiece = PIECE_WORD.test(text);
  const written = namesPiece ? undefined : writtenMove(text, fen);
  if (written) return { kind: "move", move: written, by: "code" };
  const fitting = movesInWords(text, fen);
  const [only] = fitting;
  if (only && fitting.length === 1)
    return { kind: "move", move: only, by: "code" };
  if (fitting.length > 1 && fitting.length <= MAX_CHOICES)
    return { kind: "choose", moves: fitting };

  if (!reader?.routeVoice) return { kind: "unread" };
  let legal: Move[];
  try {
    legal = new Chess(fen).moves({ verbose: true });
  } catch {
    return { kind: "unread" };
  }
  // Words that fit many moves narrow the list the reader may choose from.
  const options = (fitting.length > MAX_CHOICES ? fitting : legal).filter(
    (move) => matchesMoveDistance(text, move),
  );
  if (options.length === 0) return { kind: "unread" };
  const choice = await reader
    .routeVoice(
      {
        text,
        caption:
          "A blindfold chess game: the player cannot see the board and says the move they want to play. In opening descriptions, the king’s pawn is the e-file pawn and the queen’s pawn is the d-file pawn.",
        boardCanMove: false,
        controls: [],
        moves: options.map(({ lan, san }) => ({
          id: "move-" + lan,
          san,
          uci: lan,
        })),
      },
      signal,
    )
    .catch(() => undefined);
  const move = options.find(({ lan }) => "move-" + lan === choice);
  if (!move) return { kind: "unread" };
  // The hybrid reader names the model that answered this request.
  const by = reader.model.startsWith("Gemini Nano")
    ? "Gemini Nano"
    : "Gemini Flash";
  return { kind: "move", move, by };
}
