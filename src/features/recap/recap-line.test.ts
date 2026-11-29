import { expect, it } from "vitest";

import { recapRookLine } from "./recap-line";

it("names the new idea as its title, in a sentence Rook can say aloud", () => {
  expect(recapRookLine("Attack two targets")).toBe(
    "In your own game you found “Attack two targets”. Next time it shows up, you'll know what to look for.",
  );
  expect(recapRookLine(undefined)).toBe(
    "Every position you look at makes the next one easier to see.",
  );
});
