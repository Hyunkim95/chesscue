import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
} from "firebase/ai";

import { initializeFirebaseClient } from "../firebase/firebase-client";

// Gemini through Firebase AI Logic on ChessCue's project, on the Gemini
// Developer API's no-cost tier (owner decision, 28 November 2026). No player
// key: a quota error or any failure falls back to code-written text.
//
// Two hybrid modes, each with a reason:
// - "prefer-on-device" for understanding what the player typed or said:
//   Gemini Nano answers instantly and privately where Chrome has it, and
//   Firebase sends the same request to the cloud elsewhere.
// - "only-in-cloud" for writing a reason in words, and for asking the
//   stronger model when Nano had no answer: Nano invented chess facts in
//   testing, so explanations come from the cloud model and are checked.
//   Offline, Rook keeps the code-written text.
export type CloudWhere = "prefer-on-device" | "only-in-cloud";

export interface CloudGeminiOptions {
  readonly model: string;
  readonly system: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly where?: CloudWhere;
  readonly thinkingLevel?: "LOW" | "MEDIUM" | "HIGH";
  readonly maxOutputTokens?: number;
  readonly timeoutMs: number;
}

// "quota": the project's free tier is used up for now; "rejected": Firebase
// refused the request (App Check or configuration); "failed": anything else,
// including a timeout or an empty answer.
export type CloudGeminiReply =
  | {
      readonly status: "ok";
      readonly text: string;
      readonly source: "on-device" | "cloud";
    }
  | { readonly status: "quota" | "rejected" | "failed" };

export interface CloudGemini {
  request(input: string, signal: AbortSignal): Promise<CloudGeminiReply>;
  // The model's JSON text, or undefined on any failure.
  generate(input: string, signal: AbortSignal): Promise<string | undefined>;
}

function firebaseApp() {
  const firebase = initializeFirebaseClient({
    enableAppCheck: true,
    appCheckDebug:
      import.meta.env.DEV &&
      import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG === "true",
  });
  return firebase.status === "ready" ? firebase.services.app : undefined;
}

// Whether this build can reach Gemini through Firebase at all.
export function hasCloudGemini(): boolean {
  return firebaseApp() !== undefined;
}

function statusOf(error: unknown): "quota" | "rejected" | "failed" {
  const text = error instanceof Error ? error.message : "";
  if (/\b429\b|quota|RESOURCE_EXHAUSTED/i.test(text)) return "quota";
  if (/\b40[13]\b|app.?check|PERMISSION_DENIED|API key/i.test(text))
    return "rejected";
  return "failed";
}

// undefined where Firebase is not configured, so callers keep code text.
export function cloudGemini(
  options: CloudGeminiOptions,
): CloudGemini | undefined {
  const app = firebaseApp();
  if (!app) return undefined;
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  const understand = options.where === "prefer-on-device";
  const model = getGenerativeModel(
    ai,
    {
      mode: understand
        ? InferenceMode.PREFER_ON_DEVICE
        : InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: options.model,
        systemInstruction: options.system,
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: options.schema,
          ...(options.maxOutputTokens === undefined
            ? {}
            : { maxOutputTokens: options.maxOutputTokens }),
          ...(options.thinkingLevel === undefined
            ? {}
            : { thinkingConfig: { thinkingLevel: options.thinkingLevel } }),
        },
      },
      ...(understand && {
        onDeviceParams: {
          createOptions: {
            expectedInputs: [{ type: "text", languages: ["en"] }],
            expectedOutputs: [{ type: "text", languages: ["en"] }],
            initialPrompts: [
              {
                role: "system",
                content: [{ type: "text", value: options.system }],
              },
            ],
          },
          promptOptions: { responseConstraint: options.schema },
        },
      }),
    },
    { timeout: options.timeoutMs },
  );

  async function request(
    input: string,
    signal: AbortSignal,
  ): Promise<CloudGeminiReply> {
    try {
      const result = await model.generateContent(input, {
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(options.timeoutMs),
        ]),
      });
      const text = result.response.text();
      if (text === "") return { status: "failed" };
      return {
        status: "ok",
        text,
        source:
          result.response.inferenceSource === InferenceSource.ON_DEVICE
            ? "on-device"
            : "cloud",
      };
    } catch (error) {
      return { status: statusOf(error) };
    }
  }

  return {
    request,
    async generate(input, signal) {
      const reply = await request(input, signal);
      return reply.status === "ok" ? reply.text : undefined;
    },
  };
}
