import { describe, expect, it } from "vitest";

import {
  isLineComment,
  normaliseSpokenChess,
  parseRank,
  readLineParts,
  splitSpokenLine,
} from "./spoken-line";

// Positions and lines from the 30-game KPI set (research_notes/
// positional-reasons), each a relatable 2-3 move tactic the player missed.
const QUEEN_TRAP =
  "r1B5/2k1np2/1pnp2pq/2p1p1N1/4P3/pPNP4/P1PQ1PP1/2K5 w - - 0 20";
const ROOK_WIN = "4r1k1/1b3ppp/p7/1p3N2/1P2P3/1B1r4/P5PP/5RK1 w - - 0 24";
const ROOK_CORNER =
  "r1b1k1nr/p2p1ppp/1p1b1q2/1Bp5/3pPB2/2PP1Q2/PP3PPP/RN2K2R w KQkq - 1 9";
const BLACK_CHECK = "2Rbr2k/8/p2P4/1p6/5p2/6Pp/6PP/5NK1 b - - 0 39";

const read = (text: string, fen: string) => {
  const parse = readLineParts(splitSpokenLine(normaliseSpokenChess(text)), fen);
  return { sans: parse.moves.map(({ san }) => san), next: parse.next.kind };
};

describe("reading a spoken line", () => {
  it.each([
    [
      "knight to e6 check, the pawn takes it, then my queen takes his queen on h6",
      QUEEN_TRAP,
      ["Ne6+", "fxe6", "Qxh6"],
    ],
    [
      "knight check on e6, he takes with the f pawn and I grab the queen",
      QUEEN_TRAP,
      ["Ne6+", "fxe6", "Qxh6"],
    ],
    [
      "knight h6 check, pawn takes, bishop takes f7 check, king h8, bishop takes the rook on e8",
      ROOK_WIN,
      ["Nh6+", "gxh6", "Bxf7+", "Kh8", "Bxe8"],
    ],
    [
      "pawn to e5 attacking the queen, bishop takes the pawn, then queen takes the rook on a8",
      ROOK_CORNER,
      ["e5", "Bxe5", "Qxa8"],
    ],
    [
      "bishop b6 check, he blocks with the knight, I take his rook",
      BLACK_CHECK,
      ["Bb6+", "Ne3", "Rxc8"],
    ],
  ])("reads %s", (text, fen, sans) => {
    expect(read(text, fen)).toEqual({ sans, next: "done" });
  });

  it("reads notation and moves the opponent makes on the board as it changes", () => {
    expect(read("Ne6+, fxe6, Qxh6", QUEEN_TRAP)).toEqual({
      sans: ["Ne6+", "fxe6", "Qxh6"],
      next: "done",
    });
  });

  it("asks which move when a part fits a few", () => {
    // After Bxf7+ the black king has three squares; "king moves" fits all.
    const parse = readLineParts(
      [
        "knight h6 check",
        "pawn takes",
        "bishop takes f7 check",
        "king moves",
        "bishop takes the rook",
      ],
      ROOK_WIN,
    );
    expect(parse.moves.map(({ san }) => san)).toEqual([
      "Nh6+",
      "gxh6",
      "Bxf7+",
    ]);
    expect(parse.next).toMatchObject({
      kind: "choose",
      part: "king moves",
      rest: ["bishop takes the rook"],
    });
    if (parse.next.kind !== "choose") throw new Error("Expected a choice");
    expect(parse.next.options.map(({ san }) => san).toSorted()).toEqual([
      "Kf8",
      "Kg7",
      "Kh8",
    ]);
  });

  it("stops at a part that fits no move, and never guesses", () => {
    const parse = readLineParts(
      ["knight to e6 check", "the queen flies to the moon"],
      QUEEN_TRAP,
    );
    expect(parse.moves.map(({ san }) => san)).toEqual(["Ne6+"]);
    expect(parse.next).toEqual({
      kind: "unread",
      part: "the queen flies to the moon",
    });
  });

  it("skips words that describe no move", () => {
    expect(isLineComment("I fork")).toBe(true);
    expect(isLineComment("threatening mate")).toBe(true);
    expect(isLineComment("he takes")).toBe(false);
    expect(
      read(
        "knight to e6 check, wow, the pawn takes it, then my queen takes his queen on h6",
        QUEEN_TRAP,
      ).sans,
    ).toEqual(["Ne6+", "fxe6", "Qxh6"]);
  });

  it("ranks a fuller reading above a shorter one", () => {
    const full = readLineParts(
      ["knight to e6 check", "the pawn takes it"],
      QUEEN_TRAP,
    );
    const short = readLineParts(
      ["knight to e6 check the pawn takes it"],
      QUEEN_TRAP,
    );
    expect(parseRank(full)).toBeGreaterThan(parseRank(short));
  });
});

describe("fixing what speech recognition hears", () => {
  it.each([
    ["night to e6 chuck", "knight to e6 check"],
    ["the porn tex", "the pawn takes"],
    ["rock to see three", "rook to c3"],
    ["queen takes on h six", "queen takes on h6"],
    ["bishop to be four", "bishop to b4"],
    ["e four", "e4"],
  ])("%s", (heard, meant) => {
    expect(normaliseSpokenChess(heard)).toBe(meant);
  });

  it("leaves notation and ordinary words alone", () => {
    expect(normaliseSpokenChess("Be4 then Nf3+")).toBe("Be4 then Nf3+");
    expect(normaliseSpokenChess("a for effort")).toBe("a for effort");
  });

  it("splits a punctuated line at commas, then and and", () => {
    expect(
      splitSpokenLine(
        "knight e6, pawn takes then queen takes h6 and king moves",
      ),
    ).toEqual(["knight e6", "pawn takes", "queen takes h6", "king moves"]);
  });
});
