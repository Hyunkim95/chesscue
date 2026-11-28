import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import {
  normaliseSpokenChess,
  readLineParts,
  splitSpokenLine,
} from "../../domain/session/spoken-line";
import type { SpokenLinePart } from "../route-question/question-router";
import { checkLine } from "./check-line";
import { readSpokenLine, type LineSplitPort } from "./read-line";

// Fuzz tests for "Say your line": random words, chess words and broken model
// answers must never crash, never produce an illegal move and never read a
// move from words that name none. Seeded, so every run is the same.

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FENS = [
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "r1B5/2k1np2/1pnp2pq/2p1p1N1/4P3/pPNP4/P1PQ1PP1/2K5 w - - 0 20",
  "4r1k1/1b3ppp/p7/1p3N2/1P2P3/1B1r4/P5PP/5RK1 w - - 0 24",
  "2Rbr2k/8/p2P4/1p6/5p2/6Pp/6PP/5NK1 b - - 0 39",
  "r4rk1/ppq2p1p/4pP2/3pP1p1/6Q1/2P5/PP1n2PP/R4R1K w - - 0 19",
];

const CHESS_WORDS = [
  "king",
  "queen",
  "rook",
  "bishop",
  "knight",
  "pawn",
  "takes",
  "take",
  "captures",
  "check",
  "mate",
  "castles",
  "he",
  "my",
  "his",
  "the",
  "on",
  "to",
  "then",
  "and",
  "with",
  "back",
  "recaptures",
  "blocks",
  "moves",
  "goes",
  "plays",
  "push",
  "grab",
  "night",
  "porn",
  "rock",
  "chuck",
  "see",
  "three",
  "four",
  "e",
  "be",
  "x",
  "+",
  "#",
  "=",
  "Q",
  "O-O",
  "O-O-O",
  ",",
  "Nf3",
  "Qxg5+",
  "exd5",
  "Bb5",
  "e4",
  "h8",
  "a1",
  "g7",
  "f6",
  "d4",
  "c3",
];

// Ordinary words that name no chess move.
const PLAIN_WORDS = [
  "banana",
  "tomorrow",
  "quickly",
  "moon",
  "purple",
  "although",
  "window",
  "seven",
  "dance",
  "river",
  "hello",
  "maybe",
  "sky",
  "coffee",
  "it",
  "was",
  "a",
  "for",
  "of",
  "in",
  "really",
  "think",
  "wow",
  "um",
  "like",
  "so",
];

const pick = <T>(next: () => number, items: readonly T[]): T => {
  const item = items[Math.floor(next() * items.length)];
  if (item === undefined) throw new Error("empty list");
  return item;
};
const phrase = (next: () => number, words: readonly string[], max: number) =>
  Array.from({ length: 1 + Math.floor(next() * max) }, () =>
    pick(next, words),
  ).join(" ");

// Every move read must replay legally, in order, from the position.
function replays(fen: string, sans: readonly string[]): boolean {
  const board = new Chess(fen);
  try {
    for (const san of sans) board.move(san);
    return true;
  } catch {
    return false;
  }
}

describe("fuzzing the spoken line reader", () => {
  it("never crashes and only reads legal moves from random chess words", () => {
    const next = random(29112026);
    for (let run = 0; run < 400; run++) {
      const fen = pick(next, FENS);
      const text = Array.from({ length: 1 + Math.floor(next() * 5) }, () =>
        phrase(next, CHESS_WORDS, 6),
      ).join(", ");
      const parse = readLineParts(
        splitSpokenLine(normaliseSpokenChess(text)),
        fen,
      );
      const sans = parse.moves.map(({ san }) => san);
      expect(replays(fen, sans), `${fen} | ${text} | ${sans.join(" ")}`).toBe(
        true,
      );
      if (parse.next.kind === "choose") {
        expect(parse.next.options.length).toBeGreaterThan(1);
        expect(parse.next.options.length).toBeLessThanOrEqual(3);
        for (const option of parse.next.options)
          expect(replays(fen, [...sans, option.san])).toBe(true);
      }
    }
  });

  it("never reads a move from words that name none", () => {
    const next = random(1);
    for (let run = 0; run < 400; run++) {
      const fen = pick(next, FENS);
      const text = Array.from({ length: 1 + Math.floor(next() * 4) }, () =>
        phrase(next, PLAIN_WORDS, 8),
      ).join(", ");
      const parse = readLineParts(
        splitSpokenLine(normaliseSpokenChess(text)),
        fen,
      );
      expect(parse.moves, text).toEqual([]);
      expect(parse.next.kind, text).not.toBe("choose");
    }
  });

  it("fixes mishearings the same way when asked twice", () => {
    const next = random(7);
    for (let run = 0; run < 400; run++) {
      const text = phrase(next, [...CHESS_WORDS, ...PLAIN_WORDS], 12);
      const once = normaliseSpokenChess(text);
      expect(normaliseSpokenChess(once), text).toBe(once);
    }
  });
});

describe("fuzzing model answers", () => {
  const signal = new AbortController().signal;
  const kinds = ["speaker-move", "opponent-move", "comment"] as const;

  it("never accepts parts the player did not say", async () => {
    const next = random(42);
    for (let run = 0; run < 100; run++) {
      const fen = pick(next, FENS);
      const said = phrase(next, PLAIN_WORDS, 10);
      // The model invents chess words the player never said.
      const invented: SpokenLinePart[] = Array.from(
        { length: 1 + Math.floor(next() * 4) },
        () => ({
          text: phrase(
            next,
            ["Qxg5+", "knight takes", "Nf3", "king h8", "e4"],
            3,
          ),
          kind: pick(next, kinds),
        }),
      );
      const splitter: LineSplitPort = {
        model: "Gemini Nano",
        splitLine: () => Promise.resolve(invented),
      };
      const reading = await readSpokenLine({
        text: said,
        fen,
        splitter,
        signal,
      });
      expect(reading.by, said).toBe("code");
      expect(reading.moves).toEqual([]);
    }
  });

  it("reads only legal moves whatever the model's cuts", async () => {
    const next = random(99);
    for (let run = 0; run < 100; run++) {
      const fen = pick(next, FENS);
      const said = normaliseSpokenChess(phrase(next, CHESS_WORDS, 16));
      const words = said.split(" ");
      // Random cuts of the player's own words, so every part is copied.
      const parts: SpokenLinePart[] = [];
      let at = 0;
      while (at < words.length) {
        const length = 1 + Math.floor(next() * 4);
        parts.push({
          text: words.slice(at, at + length).join(" "),
          kind: pick(next, kinds),
        });
        at += length;
      }
      const splitter: LineSplitPort = {
        model: "Gemini Nano",
        splitLine: () => Promise.resolve(parts),
      };
      const reading = await readSpokenLine({
        text: said,
        fen,
        splitter,
        signal,
      });
      expect(
        replays(
          fen,
          reading.moves.map(({ san }) => san),
        ),
        said,
      ).toBe(true);
    }
  });

  it("survives a model that throws or never answers usefully", async () => {
    const throwing: LineSplitPort = {
      model: "Gemini Nano",
      splitLine: () => Promise.reject(new Error("wedged")),
    };
    const empty: LineSplitPort = {
      model: "Gemini Nano",
      splitLine: () => Promise.resolve([]),
    };
    for (const splitter of [throwing, empty]) {
      const reading = await readSpokenLine({
        text: "knight to e6 check the pawn takes it",
        fen: FENS[1] ?? "",
        splitter,
        signal,
      });
      expect(reading.by).toBe("code");
    }
  });
});

describe("fuzzing the line check", () => {
  const signal = new AbortController().signal;

  it("breaks at a real move of the line, or holds, for random legal lines", async () => {
    const next = random(2026);
    for (let run = 0; run < 100; run++) {
      const fen = pick(next, FENS);
      const board = new Chess(fen);
      const line: string[] = [];
      for (
        let ply = 0;
        ply < 3 + Math.floor(next() * 4) && !board.isGameOver();
        ply++
      ) {
        const move = pick(next, board.moves({ verbose: true }));
        line.push(board.move(move.san).lan);
      }
      if (line.length < 3) continue;
      // A fake Stockfish that ranks random legal moves.
      const analyze = (position: string) => {
        const legal = new Chess(position).moves({ verbose: true });
        const ranked = legal.toSorted(() => next() - 0.5).slice(0, 3);
        return Promise.resolve({
          ok: true as const,
          value: {
            candidates: ranked.map(({ lan }, index) => ({
              uci: lan,
              evaluationCpFromSideToMove: 100 - index * 40,
              principalVariation: [lan],
              depth: 14,
            })),
          },
        });
      };
      const result = await checkLine({
        position: {
          fen,
          bestUci: line[0] ?? "",
          bestCp: 100,
          solutionLine: [],
        },
        line,
        analyze,
        signal,
      });
      expect(result.ok).toBe(true);
      if (result.ok && result.value.kind === "breaks") {
        expect(result.value.ply).toBeGreaterThanOrEqual(0);
        expect(result.value.ply).toBeLessThan(line.length);
        expect(result.value.engineSan).not.toBe(result.value.engineUci);
      }
    }
  });
});
