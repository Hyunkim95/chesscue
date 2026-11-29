import { expect, it } from "vitest";

import { readPracticeGoal } from "./practice-goal";

it("reads clear wording for each destination", () => {
  expect(readPracticeGoal("I don't know what to practice")).toBe("pick");
  expect(readPracticeGoal("What should I work on today?")).toBe("pick");
  expect(readPracticeGoal("I'm so bad at calculating the moves")).toBe(
    "calculate",
  );
  expect(readPracticeGoal("I can't see lines in my head")).toBe("calculate");
  expect(readPracticeGoal("I keep hanging my pieces")).toBe("danger");
  expect(readPracticeGoal("Let's play blind")).toBe("blindfold");
  expect(readPracticeGoal("Let's play a game")).toBe("play");
  expect(readPracticeGoal("Import my Lichess games")).toBe("import");
  expect(readPracticeGoal("How am I doing?")).toBe("progress");
  expect(readPracticeGoal("I want to practice forks")).toBe("fork");
  expect(readPracticeGoal("Let's practise double attacks")).toBe("fork");
});

it("leaves anything else to the model", () => {
  expect(readPracticeGoal("I feel stuck lately")).toBeUndefined();
  expect(readPracticeGoal("hello Rook")).toBeUndefined();
  expect(readPracticeGoal("I could use help with my games")).toBeUndefined();
  expect(readPracticeGoal("What is a fork?")).toBeUndefined();
});

it.each([
  ["Go to Games", "games"],
  ["Open the Games tab, please", "games"],
  ["Take me to the Sky", "progress"],
  ["Go to Play", "play"],
  ["Show me my profile.", "profile"],
])("opens the named screen for %s", (text, goal) => {
  expect(readPracticeGoal(text)).toBe(goal);
});
