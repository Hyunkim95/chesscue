import { Chess } from "chess.js";
import { describe, expect, it, vi } from "vitest";
import { ok } from "../../shared/result/result";
import type { AnalysisEngine } from "./analysis-engine";
import { compareReviewMoves } from "./compare-review-moves";

const root = "7k/5K2/6Q1/8/8/8/8/8 w - - 0 1";
const played = () => new Chess(root).move("Qb1");
const signal = () => new AbortController().signal;

function engine(
  alternativeDepth: number,
  playedLine: readonly string[] = ["g6b1"],
) {
  const analyze = vi.fn<AnalysisEngine["analyze"]>().mockResolvedValue(
    ok({
      candidates: [
        {
          uci: "g6g7",
          evaluationCpFromSideToMove: 99_999,
          depth: alternativeDepth,
          principalVariation: ["g6g7"],
        },
        {
          uci: "g6b1",
          evaluationCpFromSideToMove: 0,
          depth: 14,
          principalVariation: playedLine,
        },
      ],
    }),
  );
  return {
    analyze,
    initialize: vi.fn(() => Promise.resolve(ok(undefined))),
    dispose: vi.fn(),
  } satisfies AnalysisEngine;
}

describe("compare review moves", () => {
  it("compares the moves from one root in one restricted search", async () => {
    const stockfish = engine(14);
    const result = await compareReviewMoves(
      stockfish,
      played(),
      "g6g7",
      signal(),
    );
    expect(stockfish.analyze).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        fen: root,
        multiPv: 2,
        depth: 14,
        timeBudgetMs: 2_000,
        searchMoves: ["g6b1", "g6g7"],
      }),
    );
    expect(result?.summary).toBe(
      "Qb1 ends in stalemate. Qg7# ends in checkmate.",
    );
  });

  it("keeps the player's side in the teaching frames when comparing an opponent's move", async () => {
    const result = await compareReviewMoves(
      engine(14),
      played(),
      "g6g7",
      signal(),
      "b",
    );
    expect(result?.played.frames[0]?.by).toBe("rook");
    expect(result?.alternative.frames[0]?.by).toBe("rook");
    expect(result?.summary).toBe(
      "Qb1 ends in stalemate. Qg7# ends in checkmate.",
    );
  });

  it("rejects a different depth and any continuation after a terminal position", async () => {
    await expect(
      compareReviewMoves(engine(13), played(), "g6g7", signal()),
    ).resolves.toBeUndefined();
    await expect(
      compareReviewMoves(
        engine(14, ["g6b1", "h8h7"]),
        played(),
        "g6g7",
        signal(),
      ),
    ).resolves.toBeUndefined();
  });
});
