import { SQUARES } from "chess.js";
import { z } from "zod";

import type { InterpretReviewQuestion } from "../../domain/analysis/review-question";
import { cloudGemini } from "./cloud-gemini";
import { FLASH_ROUTER_MODEL } from "./question-routers";

const system = `You choose a board check for Rook in a paused chess replay.
Read the player's latest words in light of the previous turn and the position shown.
A follow-up may challenge, confirm or ask for the reason behind a pin without saying "pin" again.
For a question about a knight pinned to its king, return inspect-pin and the knight's square. If the player asks about a particular square blocking that line, include that square as blocker, whether or not you think the claim is correct.
Prefer the piece clearly named in the latest turn, then the piece the question refers to in the prior turn or on the board. If no unique knight can be identified, return clarify-knight. When the player asks what the last move on this board does or why it was played, return explain-move if lastMoveSan is supplied. For requests about a different move, or other requests, return unsupported.
Choose the check only. The app investigates the position, generates the answer and controls the board.`;

const output = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("inspect-pin"),
      knight: z.enum(SQUARES),
      blocker: z.enum(SQUARES).optional(),
    })
    .strict(),
  z.object({ action: z.literal("clarify-knight") }).strict(),
  z.object({ action: z.literal("explain-move") }).strict(),
  z.object({ action: z.literal("unsupported") }).strict(),
]);

const schema = {
  type: "object",
  properties: {
    action: {
      type: "string",
      enum: ["inspect-pin", "clarify-knight", "explain-move", "unsupported"],
    },
    knight: { type: "string", enum: SQUARES },
    blocker: { type: "string", enum: SQUARES },
  },
  required: ["action"],
  additionalProperties: false,
} as const;

export const interpretReviewQuestion: InterpretReviewQuestion = async (
  context,
  signal,
) => {
  if (signal.aborted) return undefined;
  const model = cloudGemini({
    model: FLASH_ROUTER_MODEL,
    where: "only-in-cloud",
    system,
    schema,
    thinkingLevel: "LOW",
    maxOutputTokens: 1_024,
    timeoutMs: 10_000,
  });
  const text = await model?.generate(JSON.stringify(context), signal);
  if (text === undefined) return undefined;
  try {
    const parsed = output.safeParse(JSON.parse(text));
    if (parsed.success && parsed.data.action !== "unsupported")
      return parsed.data;
  } catch {
    // An invalid reply leaves the local answer in place.
  }
  return undefined;
};
