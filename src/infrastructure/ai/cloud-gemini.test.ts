import type * as FirebaseAI from "firebase/ai";
import { InferenceSource } from "firebase/ai";
import { beforeEach, expect, it, vi } from "vitest";

import { cloudGemini } from "./cloud-gemini";

const { generate, model } = vi.hoisted(() => ({
  generate: vi.fn(),
  model: vi.fn(),
}));
vi.mock("../firebase/firebase-client", () => ({
  initializeFirebaseClient: () => ({ status: "ready", services: { app: {} } }),
}));
vi.mock("firebase/ai", async (load) => ({
  ...(await load<typeof FirebaseAI>()),
  getAI: () => ({}),
  getGenerativeModel: model,
}));

const signal = new AbortController().signal;
const schema = { type: "object", properties: { why: { type: "string" } } };

beforeEach(() => {
  generate.mockReset();
  model.mockReset();
  model.mockReturnValue({ generateContent: generate });
});

it("explains only in the cloud, through Firebase AI Logic", async () => {
  generate.mockResolvedValueOnce({
    response: {
      text: () => '{"why":"Nf3 develops."}',
      inferenceSource: InferenceSource.IN_CLOUD,
    },
  });
  const gemini = cloudGemini({
    model: "gemini-3.8-flash",
    system: "Explain.",
    schema,
    timeoutMs: 1_000,
  });
  expect(await gemini?.request("{}", signal)).toEqual({
    status: "ok",
    text: '{"why":"Nf3 develops."}',
    source: "cloud",
  });
  expect(model.mock.calls[0]?.[1]).toMatchObject({
    mode: "only_in_cloud",
    inCloudParams: {
      model: "gemini-3.8-flash",
      systemInstruction: "Explain.",
      generationConfig: { responseJsonSchema: schema },
    },
  });
  expect(model.mock.calls[0]?.[1]).not.toHaveProperty("onDeviceParams");
});

it("prefers Nano on the device for reading words, with the cloud behind it", async () => {
  generate.mockResolvedValueOnce({
    response: {
      text: () => '{"why":"x"}',
      inferenceSource: InferenceSource.ON_DEVICE,
    },
  });
  const gemini = cloudGemini({
    model: "gemini-3.8-flash",
    system: "Read.",
    schema,
    where: "prefer-on-device",
    timeoutMs: 1_000,
  });
  expect(await gemini?.request("{}", signal)).toMatchObject({
    source: "on-device",
  });
  expect(model.mock.calls[0]?.[1]).toMatchObject({
    mode: "prefer_on_device",
    onDeviceParams: { promptOptions: { responseConstraint: schema } },
  });
});

it.each([
  ["[429] Resource exhausted: quota", "quota"],
  ["App Check token is invalid (403)", "rejected"],
  ["network down", "failed"],
])("turns %s into %s, so Rook keeps the code text", async (message, status) => {
  generate.mockRejectedValueOnce(new Error(message));
  const gemini = cloudGemini({
    model: "gemini-3.8-flash",
    system: "Explain.",
    schema,
    timeoutMs: 1_000,
  });
  expect(await gemini?.request("{}", signal)).toEqual({ status });
  generate.mockRejectedValueOnce(new Error(message));
  expect(await gemini?.generate("{}", signal)).toBeUndefined();
});
