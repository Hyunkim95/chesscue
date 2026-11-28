import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import { checkCaptureClaim } from "./review-capture-claim";

describe("checking a capture on the displayed board", () => {
  it("recognizes an en passant capture on the pawn's square as well as its destination", () => {
    const board = new Chess("7k/8/8/3pP3/8/8/8/4K3 w - d6 0 2");
    for (const target of ["d5", "d6"] as const) {
      const answer = checkCaptureClaim(board, target, "e5");
      expect(answer.text).toContain("exd6 is legal.");
      expect(answer.squares).toContain("d5");
      expect(answer.arrows).toContainEqual({
        from: "e5",
        to: "d6",
        kind: "attack",
      });
    }
    expect(board.get("d5")?.type).toBe("p");
  });

  it("rejects en passant when it would expose the king", () => {
    const board = new Chess("k7/8/8/4KPpr/8/8/8/8 w - g6 0 1");
    const answer = checkCaptureClaim(board, "g5", "f5");
    expect(answer.text).toBe("There is no legal capture from f5 onto g5.");
    expect(answer.arrows).toEqual([]);
  });

  it("checks the defender after the hypothetical king capture opens a line", () => {
    const board = new Chess("k7/8/8/8/r4Kp1/8/8/8 w - - 0 1");
    expect(board.attackers("g4", "b")).not.toContain("a4");
    const answer = checkCaptureClaim(board, "g4", "f4");
    expect(answer.text).toContain("Black’s rook on a4 guards g4");
    expect(answer.arrows).toContainEqual({
      from: "a4",
      to: "g4",
      kind: "attack",
    });
    expect(board.get("f4")?.type).toBe("k");
  });
});
