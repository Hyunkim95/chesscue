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
  const routers = vi.fn();
  expect(
    await routePractice({
      text: "Go to Games",
      online: false,
      routers,
      signal,
    }),
  ).toEqual({
    kind: "act",
    goal: "games",
    understood: "Rook understood · games",
  });
  expect(routers).not.toHaveBeenCalled();
});

it("recognizes fork practice without waiting on an AI router", async () => {
  const routers = vi.fn();
  await expect(
    routePractice({
      text: "I want to practice forks",
      online: true,
      routers,
      signal,
    }),
  ).resolves.toMatchObject({ kind: "act", goal: "fork" });
  expect(routers).not.toHaveBeenCalled();
});

it("returns control on abort even when the model request never settles", async () => {
  const controller = new AbortController();
  const [device] = router("Gemini Nano", "fork");
  const routeVoice = vi.fn(() => new Promise<string>(() => undefined));
  const outcome = routePractice({
    text: "Give me something about tactical geometry",
    online: true,
    routers: () => Promise.resolve({ device: { ...device, routeVoice } }),
    signal: controller.signal,
  });
  await Promise.resolve();
  expect(routeVoice).toHaveBeenCalledOnce();
  controller.abort();
  await expect(outcome).resolves.toEqual({ kind: "unrouted" });
});

it("lets the model choose only a listed destination, and acts online", async () => {
  const [device, deviceVoice] = router("Gemini Nano", "danger");
  const outcome = await routePractice({
    text: "My pieces keep falling off the board",
    online: true,
    routers: () => Promise.resolve({ device }),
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
      routers: () =>
        Promise.resolve({
          device: router("Gemini Nano", "danger")[0],
          cloud: router("Gemini Flash", "play")[0],
        }),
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
      routers: () =>
        Promise.resolve({
          device: router("Gemini Nano", "something-else")[0],
          cloud,
        }),
      signal,
    }),
  ).toMatchObject({ kind: "act", goal: "progress" });
  expect(
    await routePractice({
      text: "hello",
      online: true,
      routers: () =>
        Promise.resolve({
          device: router("Gemini Nano", "none")[0],
          cloud: router("Gemini Flash", undefined)[0],
        }),
      signal,
    }),
  ).toEqual({ kind: "unrouted" });
});
