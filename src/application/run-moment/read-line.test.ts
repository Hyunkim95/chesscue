import { describe, expect, it, vi } from "vitest";

import type { SpokenLinePart } from "../route-question/question-router";
import { checkLine } from "./check-line";
import {
  continueSpokenLine,
  readSpokenLine,
  type LineSplitPort,
} from "./read-line";

// A missed tactic from the KPI set: Ne6+ fxe6 Qxh6 wins the queen.
const FEN = "r1B5/2k1np2/1pnp2pq/2p1p1N1/4P3/pPNP4/P1PQ1PP1/2K5 w - - 0 20";
const SPOKEN =
  "knight to e6 check the pawn takes it my queen takes his queen on h6";
const signal = new AbortController().signal;

const splitter = (
  ...answers: (readonly SpokenLinePart[] | undefined)[]
): LineSplitPort & { calls: () => number } => {
  const splitLine = vi.fn<LineSplitPort["splitLine"]>();
  for (const answer of answers) splitLine.mockResolvedValueOnce(answer);
  splitLine.mockResolvedValue(undefined);
  return {
    model: "Gemini Nano",
    splitLine,
    calls: () => splitLine.mock.calls.length,
  };
};
const parts = (...texts: string[]): SpokenLinePart[] =>
  texts.map((text, index) => ({
    text,
    kind: index % 2 === 0 ? "speaker-move" : "opponent-move",
  }));
const sans = (reading: {
  readonly moves: readonly { readonly san: string }[];
}) => reading.moves.map(({ san }) => san);

describe("reading a spoken line", () => {
  it("reads a punctuated line with code alone", async () => {
    const model = splitter();
    const reading = await readSpokenLine({
      text: "knight to e6 check, the pawn takes it, then my queen takes his queen on h6",
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(reading).toMatchObject({ kind: "line", by: "code" });
    expect(sans(reading)).toEqual(["Ne6+", "fxe6", "Qxh6"]);
    expect(model.calls()).toBe(0);
  });

  it("asks the model to cut unpunctuated speech, and code reads its parts", async () => {
    const model = splitter(
      parts(
        "knight to e6 check",
        "the pawn takes it",
        "my queen takes his queen on h6",
      ),
    );
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(reading).toMatchObject({ kind: "line", by: "Gemini Nano" });
    expect(sans(reading)).toEqual(["Ne6+", "fxe6", "Qxh6"]);
  });

  it("rejects parts that change the player's words and asks again", async () => {
    const rewritten = parts("Ne6+", "fxe6", "Qxh6");
    const model = splitter(
      rewritten,
      parts(
        "knight to e6 check",
        "the pawn takes it",
        "my queen takes his queen on h6",
      ),
    );
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(sans(reading)).toEqual(["Ne6+", "fxe6", "Qxh6"]);
    expect(model.calls()).toBe(2);
  });

  it("drops parts the model tags as comments", async () => {
    const model = splitter([
      { text: "knight to e6 check", kind: "speaker-move" },
      { text: "the pawn takes it", kind: "opponent-move" },
      { text: "my queen takes his queen on h6", kind: "speaker-move" },
      { text: "his queen", kind: "comment" },
    ]);
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(sans(reading)).toEqual(["Ne6+", "fxe6", "Qxh6"]);
  });

  it("stops after five tries and keeps the furthest reading", async () => {
    // Every answer is copied but reads only one move.
    const partial = parts("knight to e6 check", "his queen");
    const model = splitter(
      partial,
      partial,
      partial,
      partial,
      partial,
      partial,
    );
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(model.calls()).toBe(5);
    expect(reading.kind).toBe("unread");
    expect(sans(reading)).toEqual(["Ne6+"]);
  });

  it("stops asking when the model gives no answer at all", async () => {
    const model = splitter(undefined);
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: model,
      signal,
    });
    expect(model.calls()).toBe(1);
    expect(reading.by).toBe("code");
  });

  it("reads with code alone when no model is available", async () => {
    const reading = await readSpokenLine({
      text: SPOKEN,
      fen: FEN,
      splitter: undefined,
      signal,
    });
    expect(reading.by).toBe("code");
    expect(reading.kind).not.toBe("line");
  });

  it("continues the line after the player picks a move", async () => {
    const fen = "4r1k1/1b3ppp/p7/1p3N2/1P2P3/1B1r4/P5PP/5RK1 w - - 0 24";
    const reading = await readSpokenLine({
      text: "knight h6 check, pawn takes, bishop takes f7 check, king moves, bishop takes the rook",
      fen,
      splitter: undefined,
      signal,
    });
    if (reading.kind !== "choose") throw new Error("Expected a choice");
    const kh8 = reading.options.find(({ san }) => san === "Kh8");
    if (!kh8) throw new Error("Expected Kh8");
    const next = continueSpokenLine(reading, kh8);
    expect(next.kind).toBe("line");
    expect(sans(next)).toEqual(["Nh6+", "gxh6", "Bxf7+", "Kh8", "Bxe8"]);
  });
});

describe("checking a line with Stockfish", () => {
  const position = {
    fen: FEN,
    bestUci: "g5e6",
    bestCp: 362,
    solutionLine: ["g5e6", "f7e6", "d2h6"],
  };
  const candidates = (...lines: [string, number][]) => ({
    ok: true as const,
    value: {
      candidates: lines.map(([uci, cp]) => ({
        uci,
        evaluationCpFromSideToMove: cp,
        principalVariation: [uci],
        depth: 14,
      })),
    },
  });

  it("holds along the solution without searching", async () => {
    const analyze = vi.fn();
    const result = await checkLine({
      position,
      line: ["g5e6", "f7e6", "d2h6"],
      analyze,
      signal,
    });
    expect(result).toEqual({ ok: true, value: { kind: "holds" } });
    expect(analyze).not.toHaveBeenCalled();
  });

  it("breaks at a reply Stockfish would not play, and names its move", async () => {
    // After Ne6+ the player expects Kb8, and Stockfish plays fxe6.
    const analyze = vi
      .fn()
      .mockResolvedValue(candidates(["f7e6", -350], ["c7b8", -900]));
    const result = await checkLine({
      position,
      line: ["g5e6", "c7b8", "d2h6"],
      analyze,
      signal,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: "breaks",
        ply: 1,
        side: "reply",
        engineUci: "f7e6",
        engineSan: "fxe6",
      },
    });
  });

  it("breaks at the player's own move when it is not the solution", async () => {
    const analyze = vi
      .fn()
      .mockResolvedValueOnce(candidates(["g5e6", 362], ["d2e3", 40]))
      .mockResolvedValueOnce(candidates(["h6g5", -40]));
    const result = await checkLine({
      position,
      line: ["d2e3", "h6g5", "e3g5"],
      analyze,
      signal,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: "breaks",
        ply: 0,
        side: "own",
        engineSan: "Ne6+",
        refutation: {
          uci: "h6g5",
          san: "Qxg5",
          evaluationCpFromSideToMove: -40,
        },
      },
    });
  });

  it("accepts a reply as good as Stockfish's", async () => {
    const analyze = vi
      .fn()
      .mockResolvedValueOnce(candidates(["f7e6", -350], ["c7b8", -360]))
      .mockResolvedValueOnce(candidates(["d2h6", 900]));
    const result = await checkLine({
      position,
      line: ["g5e6", "c7b8", "d2h6"],
      analyze,
      signal,
    });
    expect(result).toEqual({ ok: true, value: { kind: "holds" } });
  });

  it("needs the player's move, a reply and the next move", async () => {
    const result = await checkLine({
      position,
      line: ["g5e6"],
      analyze: vi.fn(),
      signal,
    });
    expect(result).toEqual({ ok: true, value: { kind: "too-short" } });
  });
});
