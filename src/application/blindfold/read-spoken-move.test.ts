import { describe, expect, it, vi } from "vitest";

import type { QuestionRouter } from "../route-question/question-router";
import { readSpokenMove } from "./read-spoken-move";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const signal = new AbortController().signal;

function reader(
  choice: string | undefined,
  model: "Gemini Nano" | "Gemini Flash",
) {
  const routeVoice = vi.fn<NonNullable<QuestionRouter["routeVoice"]>>(() =>
    Promise.resolve(choice),
  );
  const router: QuestionRouter = {
    model,
    route: () => Promise.resolve(undefined),
    readDanger: () => Promise.resolve(undefined),
    pickHint: () => Promise.resolve(undefined),
    routeVoice,
  };
  return { router, routeVoice };
}

describe("reading a blindfold move", () => {
  it("reads notation and plain words with code, never asking a model", async () => {
    const { router, routeVoice } = reader("move-g1f3", "Gemini Nano");
    for (const [text, san] of [
      ["e4", "e4"],
      ["Nf3", "Nf3"],
      // Owner report, 28 November 2026: read as the pawn move f3.
      ["knight to f3", "Nf3"],
      ["pawn to e4", "e4"],
    ] as const) {
      const reading = await readSpokenMove({
        text,
        fen: START,
        reader: router,
        signal,
      });
      expect(reading).toMatchObject({
        kind: "move",
        by: "code",
        move: { san },
      });
    }
    expect(routeVoice).not.toHaveBeenCalled();
  });

  it("offers the few moves the words fit instead of guessing", async () => {
    // Both knights can reach d2.
    const reading = await readSpokenMove({
      text: "knight to d2",
      fen: "rnbqkbnr/ppp1pppp/8/3p4/3P4/5N2/PPP1PPPP/RNBQKB1R w KQkq - 0 3",
      reader: undefined,
      signal,
    });
    expect(reading.kind).toBe("choose");
    if (reading.kind === "choose")
      expect(reading.moves.map(({ san }) => san).sort()).toEqual([
        "Nbd2",
        "Nfd2",
      ]);
  });

  it("asks the hybrid reader only for words code cannot read, and labels it", async () => {
    const { router, routeVoice } = reader("move-e2e4", "Gemini Nano");
    const reading = await readSpokenMove({
      text: "the king's pawn, two squares up",
      fen: START,
      reader: router,
      signal,
    });
    expect(routeVoice).toHaveBeenCalledOnce();
    expect(reading).toMatchObject({
      kind: "move",
      by: "Gemini Nano",
      move: { san: "e4" },
    });
  });

  it("rejects a model move that contradicts the stated distance", async () => {
    const { router, routeVoice } = reader("move-e2e3", "Gemini Nano");
    const reading = await readSpokenMove({
      text: "the king's pawn, two squares up",
      fen: START,
      reader: router,
      signal,
    });
    expect(routeVoice).toHaveBeenCalledOnce();
    const options = routeVoice.mock.calls[0]?.[0]?.moves ?? [];
    expect(options.map(({ uci }) => uci)).toContain("e2e4");
    expect(options.map(({ uci }) => uci)).not.toContain("e2e3");
    expect(options.map(({ uci }) => uci)).not.toContain("g1f3");
    expect(reading).toEqual({ kind: "unread" });
  });

  it("never plays a move the reader was not offered", async () => {
    const { router } = reader("move-e2e5", "Gemini Flash");
    expect(
      await readSpokenMove({
        text: "something odd",
        fen: START,
        reader: router,
        signal,
      }),
    ).toEqual({ kind: "unread" });
  });

  it("says it could not read the move without a reader", async () => {
    expect(
      await readSpokenMove({
        text: "the king's pawn, two squares up",
        fen: START,
        reader: undefined,
        signal,
      }),
    ).toEqual({ kind: "unread" });
  });
});
