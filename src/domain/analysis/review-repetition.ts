import type { Move } from "chess.js";

import type { ReplayFrame } from "./replay-game";

// These FENs come from chess.js replay. Its default FEN includes an en
// passant square only when there is a legal en passant capture.
const repetitionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

export function reviewRepetitionCount(
  frames: readonly ReplayFrame[],
  replayPly: number,
  displayedFen: string,
  preview: readonly Move[],
): number | undefined {
  const history = frames.slice(0, replayPly + 1);
  const root = preview[0]?.before ?? displayedFen;
  const rootPly = history.findLastIndex(({ fen }) => fen === root);
  if (rootPly < 0) return undefined;

  const positions = history.slice(0, rootPly + 1).map(({ fen }) => fen);
  for (const move of preview) {
    if (positions.at(-1) !== move.before) return undefined;
    positions.push(move.after);
  }
  if (positions.at(-1) !== displayedFen) return undefined;

  const key = repetitionKey(displayedFen);
  return positions.filter((fen) => repetitionKey(fen) === key).length;
}
