import type { Move } from "chess.js";

import {
  normaliseSpokenChess,
  parseRank,
  readLineParts,
  splitSpokenLine,
  type LineParse,
} from "../../domain/session/spoken-line";
import type { SpokenLinePart } from "../route-question/question-router";

// Who cut the words into moves: code at punctuation, or the model.
export type LineSplitter = "code" | "Gemini Nano" | "Gemini Flash";

export type LineReading =
  // Every part read as one move.
  | {
      readonly kind: "line";
      readonly moves: readonly Move[];
      readonly by: LineSplitter;
    }
  // A part fits a few moves; the player picks one, then the rest is read.
  | {
      readonly kind: "choose";
      readonly moves: readonly Move[];
      readonly part: string;
      readonly options: readonly Move[];
      readonly rest: readonly string[];
      readonly by: LineSplitter;
    }
  // A part fits no move. Rook asks for that move again.
  | {
      readonly kind: "unread";
      readonly moves: readonly Move[];
      readonly part: string | undefined;
      readonly by: LineSplitter;
    };

export interface LineSplitPort {
  // The name of the model that answered the last split.
  readonly model: string;
  splitLine(
    text: string,
    signal: AbortSignal,
  ): Promise<readonly SpokenLinePart[] | undefined>;
}

// Nano is free to ask again; each try is checked by code (owner, 29 Nov).
export const LINE_SPLIT_TRIES = 5;

const normal = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9+#= ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// The model's parts, kept only when every part copies the player's words.
// Comments are dropped; code decides what each remaining part means.
function copiedParts(
  parts: readonly SpokenLinePart[],
  said: string,
): string[] | undefined {
  const words = normal(said);
  const kept = parts.filter(({ kind }) => kind !== "comment");
  if (kept.length === 0) return undefined;
  return kept.every(
    ({ text }) => normal(text).length > 0 && words.includes(normal(text)),
  )
    ? kept.map(({ text }) => text)
    : undefined;
}

function reading(parse: LineParse, by: LineSplitter): LineReading {
  const { moves, next } = parse;
  switch (next.kind) {
    case "done":
      return moves.length > 0
        ? { kind: "line", moves, by }
        : { kind: "unread", moves, part: undefined, by };
    case "choose":
      return {
        kind: "choose",
        moves,
        part: next.part,
        options: next.options,
        rest: next.rest,
        by,
      };
    case "unread":
      return { kind: "unread", moves, part: next.part, by };
  }
}

// Reads a spoken or typed line. Code splits at punctuation and reads each
// part on the board. When that leaves the line unread, the model cuts the
// words into moves, up to LINE_SPLIT_TRIES times; every cut is read by code
// the same way, and the first that reads every part wins. Otherwise the
// furthest reading is returned, so Rook can ask about the part it stopped at.
export async function readSpokenLine({
  text,
  fen,
  splitter,
  signal,
}: {
  readonly text: string;
  readonly fen: string;
  readonly splitter: LineSplitPort | undefined;
  readonly signal: AbortSignal;
}): Promise<LineReading> {
  const said = normaliseSpokenChess(text);
  const byCode = readLineParts(splitSpokenLine(said), fen);
  let best: { parse: LineParse; by: LineSplitter } = {
    parse: byCode,
    by: "code",
  };
  // A single part is a single move; a line needs the words cut into moves.
  const codeSplit = splitSpokenLine(said).length > 1;
  if (byCode.next.kind === "done" && byCode.moves.length > 0 && codeSplit)
    return reading(byCode, "code");
  if (!splitter) return reading(byCode, "code");
  for (let tries = 0; tries < LINE_SPLIT_TRIES && !signal.aborted; tries++) {
    const parts = await splitter.splitLine(said, signal).catch(() => undefined);
    // No answer means no model (offline, quota, failure): asking again only
    // waits. Retries are for answers code rejected.
    if (parts === undefined) break;
    const copied = copiedParts(parts, said);
    if (!copied) continue;
    const parse = readLineParts(copied, fen);
    const by: LineSplitter = splitter.model.startsWith("Gemini Nano")
      ? "Gemini Nano"
      : "Gemini Flash";
    if (parse.next.kind === "done" && parse.moves.length > 0)
      return reading(parse, by);
    if (parseRank(parse) > parseRank(best.parse)) best = { parse, by };
  }
  return reading(best.parse, best.by);
}

// After the player picks one of the moves a part fitted, the rest of the
// line is read from the position after it.
export function continueSpokenLine(
  previous: Extract<LineReading, { kind: "choose" }>,
  chosen: Move,
): LineReading {
  const parse = readLineParts(previous.rest, chosen.after);
  const moves = [...previous.moves, chosen, ...parse.moves];
  return reading({ moves, next: parse.next }, previous.by);
}
