import { Chess, type Move } from "chess.js";

import { movesInWords, writtenMove } from "../game/exploration-intent";

// "Say your line" (owner decision, 29 November 2026): the player says a whole
// line, their moves and the replies they expect, each move with its square.
// Code reads every move from the words on the board as it changes; a model
// may only cut unpunctuated speech into one part per move.

// The most moves a part may fit before Rook asks which one was meant.
export const MAX_LINE_CHOICES = 3;

const NUMBER_WORDS: Readonly<Record<string, string>> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  for: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ate: "8",
};

// Speech recognition hears a file letter as a word ("see three").
const FILE_WORDS: Readonly<Record<string, string>> = {
  a: "a",
  ay: "a",
  b: "b",
  be: "b",
  bee: "b",
  c: "c",
  see: "c",
  sea: "c",
  d: "d",
  dee: "d",
  e: "e",
  ee: "e",
  f: "f",
  eff: "f",
  g: "g",
  gee: "g",
  h: "h",
  age: "h",
  aitch: "h",
};

// Piece and action words that speech recognition commonly mishears.
const WORD_FIXES: readonly (readonly [RegExp, string])[] = [
  [/\b(?:porn|pond|prawn|pawns)\b/gi, "pawn"],
  [/\b(?:night|nite|knights|nights)\b/gi, "knight"],
  [/\b(?:rock|rocks|rooks|brook)\b/gi, "rook"],
  [/\bbishops\b/gi, "bishop"],
  [/\bqueens\b/gi, "queen"],
  [/\bkings\b/gi, "king"],
  [/\b(?:chuck|cheque|czech|checks)\b/gi, "check"],
  [/\b(?:tex|tax)\b/gi, "takes"],
];

// A file heard as a letter or a word, a space, then a rank heard as a digit
// or a word ("see three", "e four"). Written squares such as "e4" and
// notation such as "Be4" have no space and are left alone.
const SPOKEN_SQUARE =
  /\b(ay|a|be|bee|b|see|sea|c|dee|d|ee|e|eff|f|gee|g|age|aitch|h)[ -](one|two|three|four|for|five|six|seven|eight|ate|[1-8])\b/g;

// The player's words with common mishearings of chess words fixed and
// spoken squares joined ("e four" to "e4"). Punctuation and notation stay.
export function normaliseSpokenChess(text: string): string {
  let out = text.replace(/[’]/g, "'");
  for (const [pattern, word] of WORD_FIXES) out = out.replace(pattern, word);
  out = out.replace(
    SPOKEN_SQUARE,
    (whole: string, file: string, rank: string) => {
      const letter = FILE_WORDS[file];
      const digit = NUMBER_WORDS[rank] ?? rank;
      // "a for" is ordinary speech, not a square.
      if (letter === undefined || (file === "a" && rank === "for"))
        return whole;
      return `${letter}${digit}`;
    },
  );
  return out.replace(/\s+/g, " ").trim();
}

// Where a punctuated line breaks: commas, full stops, "then" and "and".
export function splitSpokenLine(text: string): string[] {
  return text
    .split(/[,;.!?]|\band then\b|\bthen\b|\band\b|\bafter that\b/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

const MOVE_WORD =
  /\b(?:king|queen|rook|bishop|knight|pawn|takes?|took|captures?|recaptures?|grabs?|wins?|check|castles?|castling|blocks?|moves?|goes|plays?|push(?:es)?|[a-h][1-8])\b/;
const PIECE_WORD = /\b(?:king|queen|rook|bishop|knight|pawn|castles?)\b/;

// Words that describe no move, such as "I fork" or "threatening mate".
export function isLineComment(part: string): boolean {
  return (
    !MOVE_WORD.test(part.toLowerCase()) &&
    !/[KQRBN]?[a-h]?x?[a-h][1-8]/.test(part)
  );
}

// The legal moves one part of a line describes on this board.
export function movesForPart(part: string, fen: string): Move[] {
  // "knight to f3" names a piece, so its bare square is not a pawn move.
  const written = PIECE_WORD.test(part.toLowerCase())
    ? undefined
    : writtenMove(part, fen);
  return written ? [written] : movesInWords(part, fen);
}

export type PartReading =
  | { readonly kind: "done" }
  // The part fits a few legal moves; the player picks one.
  | {
      readonly kind: "choose";
      readonly part: string;
      readonly options: readonly Move[];
      readonly rest: readonly string[];
    }
  | { readonly kind: "unread"; readonly part: string };

export interface LineParse {
  // The moves read so far, in order from the position.
  readonly moves: readonly Move[];
  readonly next: PartReading;
}

// Reads each part as one move on the board as it changes, so "he takes" is
// read for the opponent after the player's move. Stops at the first part
// that fits no move or several.
export function readLineParts(
  parts: readonly string[],
  fen: string,
): LineParse {
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return { moves: [], next: { kind: "unread", part: parts[0] ?? "" } };
  }
  const moves: Move[] = [];
  for (const [index, part] of parts.entries()) {
    if (isLineComment(part)) continue;
    const fitting = movesForPart(part, board.fen());
    const [only] = fitting;
    if (only && fitting.length === 1) {
      moves.push(board.move(only.san));
      continue;
    }
    if (fitting.length > 1 && fitting.length <= MAX_LINE_CHOICES)
      return {
        moves,
        next: {
          kind: "choose",
          part,
          options: fitting,
          rest: parts.slice(index + 1),
        },
      };
    return { moves, next: { kind: "unread", part } };
  }
  return { moves, next: { kind: "done" } };
}

// How far a reading got, to keep the best of several ways of cutting the
// words: more moves read, then a choice over a part that fits nothing.
export function parseRank(parse: LineParse): number {
  const finished =
    parse.next.kind === "done" ? 2 : parse.next.kind === "choose" ? 1 : 0;
  return parse.moves.length * 3 + finished;
}
