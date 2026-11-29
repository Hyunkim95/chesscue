import { Chess } from "chess.js";
import { expect, it } from "vitest";

import { brokenLineFrames } from "./say-line";

const FEN = "r1B5/2k1np2/1pnp2pq/2p1p1N1/4P3/pPNP4/P1PQ1PP1/2K5 w - - 0 20";

it("shows the expected reply before switching to Rook's reply at the same decision", () => {
  const board = new Chess(FEN);
  const first = board.move("Ne6+");
  const expected = board.move("Kb8");
  const following = board.move("Qxh6");
  const answer = new Chess(expected.before).move("fxe6");

  const frames = brokenLineFrames(
    {
      kind: "breaks",
      side: "reply",
      ply: 1,
      fen: expected.before,
      engineSan: answer.san,
      engineUci: answer.lan,
      bestCp: -350,
    },
    [first, expected, following],
    "w",
  );

  expect(frames.map(({ fen }) => fen)).toEqual([
    first.after,
    expected.after,
    answer.after,
  ]);
  expect(frames[1]?.caption).toBe("Your line breaks at Kb8.");
  expect(frames[2]?.caption).toContain("fxe6");
  expect(frames[2]?.caption).toContain("take your knight");
});
