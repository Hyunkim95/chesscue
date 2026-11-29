import { describe, expect, it } from "vitest";

import { isCalculateLine } from "./calculate";

// Lines from the 30-game KPI set (research_notes/positional-reasons) and a
// classic miniature, each with whether a person can calculate it.
describe("which moments are Calculate puzzles", () => {
  it.each([
    [
      "a check that uncovers an attack on the queen, payoff on move 2",
      "r1B5/2k1np2/1pnp2pq/2p1p1N1/4P3/pPNP4/P1PQ1PP1/2K5 w - - 0 20",
      ["g5e6", "f7e6", "d2h6", "a8c8", "f2f4", "c7d7"],
    ],
    [
      "Légal's mate: Bxf7+ Ke7 Nd5#",
      "rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6",
      ["c4f7", "e8e7", "c3d5"],
    ],
    [
      "a forced mate in two",
      "r4rk1/ppq2p1p/4pP2/3pP1p1/6Q1/2P5/PP1n2PP/R4R1K w - - 0 19",
      ["g4g5", "g8h8", "g5g7"],
    ],
    [
      "two checks that win the rook",
      "4r1k1/1b3ppp/p7/1p3N2/1P2P3/1B1r4/P5PP/5RK1 w - - 0 24",
      ["f5h6", "g7h6", "b3f7", "g8h8", "f7e8", "b7e4"],
    ],
  ])("%s", (_name, fen, line) => {
    expect(isCalculateLine(fen, line)).toBe(true);
  });

  it.each([
    [
      "a free rook: one move, a Spot puzzle",
      "5r2/1pk5/p1p1p3/2Bp3P/3P2p1/8/1PPKN1P1/7R w - - 2 34",
      ["c5f8", "c6c5", "h5h6"],
    ],
    [
      "a slow squeeze that wins on move six",
      "r4rk1/p2nqp1p/1p2bnp1/2p3N1/8/2BB4/P1Q2PPP/R3R1K1 w - - 0 17",
      [
        "g5e6",
        "f7e6",
        "d3c4",
        "f8e8",
        "e1e6",
        "e7e6",
        "c2b3",
        "g8f7",
        "a1e1",
        "e6c4",
        "b3c4",
        "f7f8",
      ],
    ],
    [
      "a line that wins nothing",
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      ["e2e4", "e7e5", "g1f3", "b8c6"],
    ],
    [
      "no line at all",
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
      [],
    ],
    ["a broken position", "not a position", ["e2e4"]],
  ])("%s", (_name, fen, line) => {
    expect(isCalculateLine(fen, line)).toBe(false);
  });
});
