import { SQUARES } from "chess.js";
import type { SelectComparisonTeaching } from "../../application/analyze-game/compare-review-moves";
import { z } from "zod";

import {
  REVIEW_CONCEPT_IDS,
  REVIEW_CONCEPT_VIEWS,
  REVIEW_CONCEPTS,
} from "../../domain/analysis/review-concepts";
import {
  COMPARISON_BRANCHES,
  PIN_SUBJECT_TYPES,
  type InterpretReviewQuestion,
} from "../../domain/analysis/review-question";
import { cloudGemini } from "./cloud-gemini";
import { FLASH_ROUTER_MODEL } from "./question-routers";

const system = `You choose a playbook action for Rook in a paused chess replay.
Read the player's latest words in light of the previous turn and the position shown.
A follow-up may challenge, confirm or ask for the reason behind a pin without saying "pin" again.
For a question about a piece pinned to its king, return inspect-pin and the target square of the pinned piece. Include destination when the player asks whether that piece can move to a specific square or capture the pinning piece. If the player asks about a particular square blocking that line, include that square as blocker, whether or not you think the claim is correct.
Prefer the piece clearly named in the latest turn, then the piece the question refers to in the prior turn or on the board. If no unique piece can be identified, return clarify-pin. With inspect-pin or clarify-pin, you may include piece (p, n, b, r, or q) when the player identifies its type. Omit piece for other actions. For an explanation or comparison, distinguish asking what the last move achieved from asking how it compares with an alternative. For what the last move achieved, return explain-move if lastMoveSan is supplied. For asking whether a different move was stronger, return compare-move when comparisonMoves is supplied. If the player names an alternative, copy its alternativeUci from comparisonMoves. If an alternative is requested without naming a move, omit alternativeUci so the engine can find one. Return unsupported when a named move does not match the list or the question falls outside these actions.
When the player asks which moves to play on the board shown, or asks why a particular move would be worse here, return compare-position. Copy firstUci from shownMoves. If they name two moves, copy secondUci in the order asked. With one named move, omit secondUci so the engine can find a comparison. Use compare-move when the question refers back to the last move.
For either comparison, include preferredLine only if the player asks to understand the consequence of a particular move. For compare-move, played means lastMoveSan and alternative means alternativeUci. For compare-position, played means firstUci and alternative means secondUci. For example, if the last move was Rd2 and the player asks what Rd2 allows compared with Rd3, set preferredLine to played. If they ask about the difference in general or refer to whichever move turns out better, omit preferredLine. Stockfish determines which move is stronger.
If the player wants to check whether a capture is legal or can be recaptured, choose inspect-capture. Use target for the square of the piece to be taken and from only when the player identifies the capturing piece. Use the selected square when "this piece" clearly refers to it. The app will check legal captures and replies. If the target square remains ambiguous, return clarify-capture.
If comparisonSteps is present and the player asks to see a specific point in that checked comparison, return show-comparison-step with its branch and step. Choose an actual step from the supplied list whose SAN or caption demonstrates what they asked about.
For a question about repeated positions or threefold repetition in the game or variation shown, return inspect-repetition. The app will use the saved move history and the current variation to check it.
For a general chess term or technique rather than a claim about the position shown, return describe-concept with a supported concept and view. The views are definition, example, contrast with its nearest lookalike, or test to recognize it. Use referencedConcept for follow-ups referring to the idea just discussed. The concept aliases are ${JSON.stringify(REVIEW_CONCEPT_IDS.map((id) => ({ id, aliases: REVIEW_CONCEPTS[id].aliases })))}.
Choose the check only. The app investigates the position, generates the answer and controls the board.`;

const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

const output = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("inspect-pin"),
      target: z.enum(SQUARES),
      piece: z.enum(PIN_SUBJECT_TYPES).optional(),
      destination: z.enum(SQUARES).optional(),
      blocker: z.enum(SQUARES).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("clarify-pin"),
      piece: z.enum(PIN_SUBJECT_TYPES).optional(),
    })
    .strict(),
  z.object({ action: z.literal("clarify-capture") }).strict(),
  z.object({ action: z.literal("explain-move") }).strict(),
  z
    .object({
      action: z.literal("compare-move"),
      alternativeUci: uci.optional(),
      preferredLine: z.enum(COMPARISON_BRANCHES).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("compare-position"),
      firstUci: uci,
      secondUci: uci.optional(),
      preferredLine: z.enum(COMPARISON_BRANCHES).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("inspect-capture"),
      target: z.enum(SQUARES),
      from: z.enum(SQUARES).optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("show-comparison-step"),
      branch: z.enum(COMPARISON_BRANCHES),
      step: z.number().int().min(1),
    })
    .strict(),
  z.object({ action: z.literal("inspect-repetition") }).strict(),
  z
    .object({
      action: z.literal("describe-concept"),
      concept: z.enum(REVIEW_CONCEPT_IDS),
      view: z.enum(REVIEW_CONCEPT_VIEWS),
    })
    .strict(),
  z.object({ action: z.literal("unsupported") }).strict(),
]);

const schema = {
  type: "object",
  properties: {
    action: {
      type: "string",
      enum: [
        "inspect-pin",
        "clarify-pin",
        "clarify-capture",
        "explain-move",
        "compare-move",
        "compare-position",
        "inspect-capture",
        "show-comparison-step",
        "inspect-repetition",
        "describe-concept",
        "unsupported",
      ],
    },
    piece: { type: "string", enum: PIN_SUBJECT_TYPES },
    destination: { type: "string", enum: SQUARES },
    blocker: { type: "string", enum: SQUARES },
    alternativeUci: { type: "string" },
    target: { type: "string", enum: SQUARES },
    from: { type: "string", enum: SQUARES },
    firstUci: { type: "string" },
    secondUci: { type: "string" },
    branch: { type: "string", enum: COMPARISON_BRANCHES },
    preferredLine: { type: "string", enum: COMPARISON_BRANCHES },
    step: { type: "integer", minimum: 1 },
    concept: { type: "string", enum: REVIEW_CONCEPT_IDS },
    view: { type: "string", enum: REVIEW_CONCEPT_VIEWS },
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

const comparisonFocus = z.enum(["stronger-line", "weaker-line"]);
const focusResponse = z.object({ focus: comparisonFocus }).strict();

export const selectComparisonTeaching: SelectComparisonTeaching = async (
  question,
  teachingOptions,
  signal,
) => {
  if (signal.aborted) return undefined;
  const model = cloudGemini({
    model: FLASH_ROUTER_MODEL,
    where: "only-in-cloud",
    system: `You are Rook, a chess teacher. Both option explanations are already checked on the board. Choose the explanation that answers the player's question. If they ask what their move allowed, choose the weaker-line explanation. If they ask what the stronger move achieves, choose the stronger-line explanation. Return only the focus.`,
    schema: {
      type: "object",
      properties: { focus: { type: "string", enum: comparisonFocus.options } },
      required: ["focus"],
      additionalProperties: false,
    },
    thinkingLevel: "LOW",
    maxOutputTokens: 256,
    timeoutMs: 8_000,
  });
  const text = await model?.generate(
    JSON.stringify({ question, teachingOptions }),
    signal,
  );
  if (text === undefined) return undefined;
  try {
    const parsed = focusResponse.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.focus : undefined;
  } catch {
    return undefined;
  }
};
