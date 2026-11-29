import { expect, it, vi } from "vitest";

import type { QuestionRouter } from "./question-router";
import { routePractice } from "./route-practice";

const signal = new AbortController().signal;

function router(model: string, choice: string | undefined) {
  const routeVoice = vi.fn<NonNullable<QuestionRouter["routeVoice"]>>(() =>
    Promise.resolve(choice),
  );
  const value: QuestionRouter = {
    model,
    route: vi.fn(),
    readDanger: vi.fn(),
    pickHint: vi.fn(),
    routeVoice,
  };
  return [value, routeVoice] as const;
}

it("acts on clear wording without asking a model", async () => {
  const [device, deviceVoice] = router("Gemini Nano", "play");
  expect(
    await routePractice({
      text: "I'm so bad at calculating the moves",
      online: false,
      device,
      cloud: undefined,
      signal,
    }),
  ).toEqual({
    kind: "act",
    goal: "calculate",
    understood: "Rook understood · calculating",
  });
  expect(deviceVoice).not.toHaveBeenCalled();
});

it("lets the model choose only a listed destination, and acts online", async () => {
  const [device, deviceVoice] = router("Gemini Nano", "danger");
  const outcome = await routePractice({
    text: "My pieces keep falling off the board",
    online: true,
    device,
    cloud: undefined,
    signal,
  });
  expect(outcome).toEqual({
    kind: "act",
    goal: "danger",
    understood: "Gemini Nano understood · what's in danger",
  });
  expect(deviceVoice).toHaveBeenCalledWith(
    expect.objectContaining({
      boardCanMove: false,
      moves: [],
      controls: expect.arrayContaining([
        { id: "calculate", label: "Practise calculating a line in my head" },
      ]) as unknown,
    }),
    signal,
  );
});

it("asks before acting on a model's reading offline", async () => {
  expect(
    await routePractice({
      text: "My pieces keep falling off the board",
      online: false,
      device: router("Gemini Nano", "danger")[0],
      cloud: router("Gemini Flash", "play")[0],
      signal,
    }),
  ).toMatchObject({ kind: "confirm", goal: "danger" });
});

it("tries the cloud online when the device has no answer, and ignores unlisted ids", async () => {
  const [cloud] = router("Gemini Flash", "progress");
  expect(
    await routePractice({
      text: "Am I getting any better?",
      online: true,
      device: router("Gemini Nano", "something-else")[0],
      cloud,
      signal,
    }),
  ).toMatchObject({ kind: "act", goal: "progress" });
  expect(
    await routePractice({
      text: "hello",
      online: true,
      device: router("Gemini Nano", "none")[0],
      cloud: router("Gemini Flash", undefined)[0],
      signal,
    }),
  ).toEqual({ kind: "unrouted" });
});
