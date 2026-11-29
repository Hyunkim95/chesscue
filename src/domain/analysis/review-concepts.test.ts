import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import { answerReviewQuestion, checkReviewQuestion } from "./review-question";

describe("the Review concept reference", () => {
  const position = new Chess();
  const move = position.move("e4");
  const preview = { fen: move.after, move, previewMoves: [move] };

  it("recognizes a registered alias offline without closing the preview", () => {
    const answer = answerReviewQuestion(
      preview,
      move.before,
      "Define a semi-open file",
    );
    expect(answer).toMatchObject({
      ...preview,
      concept: "half-open-file",
    });
    expect(answer?.answer).toMatch(/none of your pawns.*opponent/);
  });

  it("gives a way to test a concept without starting a drill or branching the board", () => {
    const answer = checkReviewQuestion(preview, {
      action: "describe-concept",
      concept: "absolute-pin",
      view: "test",
    });
    expect(answer).toMatchObject({
      ...preview,
      concept: "absolute-pin",
      showEvidence: false,
    });
    expect(answer?.answer).toMatch(/expose the king to check/);
  });

  it("distinguishes the checked stalemate example from the mate near-miss", () => {
    const board = new Chess("7k/5K2/6Q1/8/8/8/8/8 w - - 0 1");
    expect(new Chess(board.move("Qb1").after).isStalemate()).toBe(true);
    board.undo();
    expect(new Chess(board.move("Qg7#").after).isCheckmate()).toBe(true);
    expect(
      checkReviewQuestion(preview, {
        action: "describe-concept",
        concept: "stalemate",
        view: "contrast",
      })?.answer,
    ).toContain("queen on g7");
  });
});
