import { expect, it, vi } from "vitest";

import { readingMemo } from "./reading-memo";

it("computes once, remembers undefined answers, and drains only what is new", () => {
  const memo = readingMemo<string | undefined>(10);
  const compute = vi.fn(() => undefined);
  expect(memo.read("a", compute)).toBeUndefined();
  expect(memo.read("a", compute)).toBeUndefined();
  expect(compute).toHaveBeenCalledOnce();
  expect(memo.read("b", () => "x")).toBe("x");
  expect(memo.drain()).toEqual([
    ["a", undefined],
    ["b", "x"],
  ]);
  expect(memo.drain()).toEqual([]);
});

it("answers primed keys without computing, as the page does after the worker", () => {
  const page = readingMemo<string>(10);
  page.prime([["fen|line", "fork-unit"]]);
  const compute = vi.fn(() => "recomputed");
  expect(page.read("fen|line", compute)).toBe("fork-unit");
  expect(compute).not.toHaveBeenCalled();
});

it("stays within its size", () => {
  const memo = readingMemo<number>(2);
  for (const key of ["a", "b", "c"]) memo.read(key, () => 1);
  const compute = vi.fn(() => 2);
  memo.read("a", compute);
  expect(compute).toHaveBeenCalledOnce();
});
