import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import type { ReplayFrame } from "./replay-game";
import { reviewRepetitionCount } from "./review-repetition";

function recorded(
  fen: string,
  moves: readonly string[],
): readonly ReplayFrame[] {
  const board = new Chess(fen);
  return [
    {
      ply: 0,
      fen: board.fen(),
      lastMoveUci: null,
      lastMoveSan: null,
      captures: [],
    },
    ...moves.map((uci, index) => {
      const move = board.move(uci);
      return {
        ply: index + 1,
        fen: move.after,
        lastMoveUci: move.lan,
        lastMoveSan: move.san,
        captures: [],
      };
    }),
  ];
}

describe("review repetition", () => {
  it("does not equate a returned position with one that still has castling rights", () => {
    const moves = ["h1h2", "e8f8", "h2h1", "f8e8"];
    const history = recorded("4k3/8/8/8/8/8/8/4K2R w K - 0 1", [
      ...moves,
      ...moves,
    ]);
    expect(
      reviewRepetitionCount(history, 8, history.at(-1)?.fen ?? "", []),
    ).toBe(2);
  });

  it("does not count an earlier position with a legal en passant capture", () => {
    const history = recorded("7k/8/8/3pP3/8/8/8/4K3 w - d6 0 2", [
      "e1f1",
      "h8g8",
      "f1e1",
      "g8h8",
    ]);
    expect(
      reviewRepetitionCount(history, 4, history.at(-1)?.fen ?? "", []),
    ).toBe(1);
  });
});
