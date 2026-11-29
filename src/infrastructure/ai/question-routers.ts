import { z } from "zod";

import {
  DANGER_COACH_REQUESTS,
  NO_DANGER,
  questionIntents,
  type DangerContext,
  type HintContext,
  type QuestionContext,
  type QuestionIntent,
  type QuestionRouter,
  type SpokenLinePart,
  spokenPartKinds,
} from "../../application/route-question/question-router";
import { cloudGemini, hasCloudGemini } from "./cloud-gemini";

// The routing prompt from research_notes/rook-intent-spike: Gemini 3.8 Flash
// routed 30/30 and 11/12 threat questions; Gemini Nano 28/30 and 9/12. The
// model returns only an intent; code takes moves from notation or the board.
const SYSTEM = [
  "You route a chess learner's message during a review of a position.",
  "Choose the intent:",
  "why = asks the reason a specific move is good or bad;",
  "what-if = proposes trying a move to see what happens;",
  "show = wants the coach to show the better move or line;",
  "hint = directly requests a hint, clue, or a scan of checks, captures or threats;",
  "threats = asks what the opponent threatens, could capture or is attacking, or whether their own pieces or king are in danger;",
  "reflect = explains what they were thinking or planning;",
  "other = anything else.",
].join(" ");

// Spot the danger: the model picks the checked fact the learner's words
// describe, from a closed list, so a partial answer can get a nudge.
const EXERCISE_COACH_SYSTEM = [
  "You interpret a learner's turn in a Spot the Danger exercise.",
  "They can propose an answer, ask for a hint, or ask to be shown the threat.",
  "For 'Give me a clue' or similar requests for a nudge, return request-hint.",
  "For 'Just tell me what is threatened' or 'Show the answer and why', return request-explanation. A direct request to explain the danger is an explanation request.",
  "When they propose a specific danger, treat it as an answer even when they phrase it as a question.",
  "You get their words and a list of checked facts about the position, each with an id.",
  "When the player offers a guess, return the id of the matching fact, or none if their guess matches no fact.",
  "Naming a piece, its square or what attacks it is enough to match that piece's fact.",
  "Never choose a fact the learner did not describe.",
].join(" ");

// Nano only matches an answer against checked facts. Explicit teaching
// requests take a separate route so they don't dilute this language task.
const DANGER_SYSTEM = [
  "A chess learner says what they think is in danger on their own side of the board.",
  "You get their words and a list of checked facts about the position, each with an id.",
  "Return the id of the one fact their words describe, or none when they describe none of them.",
  "Naming a piece, its square or what attacks it is enough to match that piece's fact.",
  "Never choose a fact the learner did not describe.",
].join(" ");

const HINT_SYSTEM = [
  "A chess learner said what they see in a position.",
  "You get their words and a list of hints, each with an id and when to choose it.",
  "Return the id of the one hint whose condition best fits their words.",
].join(" ");

const VOICE_SYSTEM = [
  "Interpret a player's speech in a hands-free chess lesson.",
  "Use the caption and currently available controls to understand requests phrased in the player's own words.",
  "Choose a control only when the player clearly wants that action. A question that directly means a visible control can select it.",
  "Choose a supplied move id only for an instruction to play that exact move, never for a hypothetical, question, negation, or ambiguous description.",
  "Never recommend a move, infer missing squares, or pick a convenient legal move when the request is unclear.",
  "Choose clarify-move when the player wants to play a move but hasn't identified a unique legal move, if that choice is available.",
  "Return none for anything that doesn't clearly match one available action.",
].join(" ");

// "Say your line" (research_notes/say-your-line): Nano cut unpunctuated
// speech into moves well enough that, with code reading each part on the
// board and up to five tries, 14 of 20 lines read exactly and none wrongly.
// The words are copied, never rewritten; code checks the copy.
const LINE_SYSTEM = [
  "A chess player describes a line out loud. The text may have no punctuation.",
  "Split it into parts, one part per move, in order, copying the player's words exactly. Do not change, add or drop words.",
  "Keep words that describe a move in that move's part, such as 'with check' or 'attacking the queen'.",
  "Tag each part: speaker-move (the player's own move), opponent-move (the reply they expect from the other side, often 'he ...'), or comment (words that are not a move, such as 'I fork' or 'threatening mate').",
  'Example input: bishop takes h7 check king takes knight g5 check he goes back to g8 then queen h5. Example output: {"parts":[{"text":"bishop takes h7 check","kind":"speaker-move"},{"text":"king takes","kind":"opponent-move"},{"text":"knight g5 check","kind":"speaker-move"},{"text":"he goes back to g8","kind":"opponent-move"},{"text":"then queen h5","kind":"speaker-move"}]}',
].join(" ");

// Bounded so a runaway answer stops early: a spoken line is a few moves.
const MAX_LINE_PARTS = 12;
const MAX_PART_LENGTH = 80;
const lineConstraint = {
  type: "object",
  properties: {
    parts: {
      type: "array",
      maxItems: MAX_LINE_PARTS,
      items: {
        type: "object",
        properties: {
          text: { type: "string", maxLength: MAX_PART_LENGTH },
          kind: { type: "string", enum: [...spokenPartKinds] },
        },
        required: ["text", "kind"],
        additionalProperties: false,
      },
    },
  },
  required: ["parts"],
  additionalProperties: false,
} as const;

const lineSchema = z
  .object({
    parts: z
      .array(
        z
          .object({
            text: z.string().min(1).max(MAX_PART_LENGTH),
            kind: z.enum(spokenPartKinds),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_LINE_PARTS),
  })
  .strict();

export function parseLineSplit(
  text: string,
): readonly SpokenLinePart[] | undefined {
  try {
    const checked = lineSchema.safeParse(JSON.parse(text));
    return checked.success ? checked.data.parts : undefined;
  } catch {
    return undefined;
  }
}

const responseSchema = z.object({ intent: z.enum(questionIntents) }).strict();
const responseConstraint = {
  type: "object",
  properties: { intent: { type: "string", enum: [...questionIntents] } },
  required: ["intent"],
  additionalProperties: false,
} as const;

export const FLASH_ROUTER_MODEL = "gemini-3.8-flash";
const TIMEOUT_MS = 8_000;

function prompt({ text, learnerPlayed, legalMoves }: QuestionContext): string {
  return JSON.stringify({ message: text, learnerPlayed, legalMoves });
}

function parse(text: string): QuestionIntent | undefined {
  try {
    const checked = responseSchema.safeParse(JSON.parse(text));
    return checked.success ? checked.data.intent : undefined;
  } catch {
    return undefined;
  }
}

// Only an id from the supplied list, or none, is a reading.
export function parseDangerReading(
  text: string,
  ids: readonly string[],
  coaching = false,
): string | undefined {
  const allowed = dangerReadingIds(ids, coaching);
  try {
    const checked = z
      .object({ fact: z.enum(allowed) })
      .strict()
      .safeParse(JSON.parse(text));
    return checked.success ? checked.data.fact : undefined;
  } catch {
    return undefined;
  }
}

export function parseHintPick(
  text: string,
  ids: readonly string[],
): string | undefined {
  const [first, ...rest] = ids;
  if (first === undefined) return undefined;
  try {
    const checked = z
      .object({ hint: z.enum([first, ...rest]) })
      .strict()
      .safeParse(JSON.parse(text));
    return checked.success ? checked.data.hint : undefined;
  } catch {
    return undefined;
  }
}

function hintConstraint(ids: readonly string[]) {
  return {
    type: "object",
    properties: { hint: { type: "string", enum: [...ids] } },
    required: ["hint"],
    additionalProperties: false,
  } as const;
}

function dangerReadingIds(ids: readonly string[], coaching: boolean) {
  return [
    NO_DANGER,
    ...ids,
    ...(coaching ? DANGER_COACH_REQUESTS : []),
  ] as const;
}

function dangerConstraint(ids: readonly string[], coaching: boolean) {
  return {
    type: "object",
    properties: {
      fact: { type: "string", enum: dangerReadingIds(ids, coaching) },
    },
    required: ["fact"],
    additionalProperties: false,
  } as const;
}

// Sends one prompt and returns the model's JSON text, or undefined.
interface Answer {
  readonly text: string;
  readonly source: "on-device" | "cloud";
}
type Generate = (
  system: string,
  constraint: Readonly<Record<string, unknown>>,
  input: string,
  signal: AbortSignal,
) => Promise<Answer | undefined>;

function generate(
  model: string,
  where: "prefer-on-device" | "only-in-cloud",
): Generate | undefined {
  if (!hasCloudGemini()) return undefined;
  return async (system, constraint, input, signal) => {
    const reply = await cloudGemini({
      model,
      system,
      schema: constraint,
      where,
      ...(where === "only-in-cloud" && { thinkingLevel: "LOW" as const }),
      timeoutMs: TIMEOUT_MS,
    })?.request(input, signal);
    return reply?.status === "ok"
      ? { text: reply.text, source: reply.source }
      : undefined;
  };
}

// Firebase AI Logic hybrid: Gemini Nano on the device where Chrome has it,
// the same request in the cloud elsewhere. Reading words is short and
// checked by code, so either side may answer.
const hybridGenerate = () => generate(FLASH_ROUTER_MODEL, "prefer-on-device");
// The stronger cloud model, asked when the first reading had no answer.
const flashGenerate = () => generate(FLASH_ROUTER_MODEL, "only-in-cloud");

function router(
  generate: Generate | undefined,
  reviewExercise = false,
): QuestionRouter | undefined {
  if (!generate) return undefined;
  // Which model read the last request, for "… understood" labels.
  let lastSource: Answer["source"] = "on-device";
  // Any failure reads as no answer, so Rook falls back to code.
  const ask = async (
    system: string,
    constraint: Readonly<Record<string, unknown>>,
    input: string,
    signal: AbortSignal,
  ) => {
    try {
      const answer = await generate(system, constraint, input, signal);
      if (answer) lastSource = answer.source;
      return answer?.text;
    } catch {
      return undefined;
    }
  };
  return {
    get model() {
      return lastSource === "on-device" ? "Gemini Nano" : "Gemini Flash";
    },
    async route(context, signal) {
      const text = await ask(
        SYSTEM,
        responseConstraint,
        prompt(context),
        signal,
      );
      return text === undefined ? undefined : parse(text);
    },
    // The fact ids change with the position, so each reading gets a model
    // constrained to that position's ids.
    async readDanger({ text, facts, coaching }: DangerContext, signal) {
      const ids = facts.map(({ id }) => id);
      const answer = await ask(
        reviewExercise ? EXERCISE_COACH_SYSTEM : DANGER_SYSTEM,
        dangerConstraint(ids, reviewExercise),
        JSON.stringify({
          message: text,
          facts,
          ...(reviewExercise && { coaching }),
        }),
        signal,
      );
      return answer === undefined
        ? undefined
        : parseDangerReading(answer, ids, reviewExercise);
    },
    async pickHint({ text, options }: HintContext, signal) {
      const ids = options.map(({ id }) => id);
      if (ids.length === 0) return undefined;
      const answer = await ask(
        HINT_SYSTEM,
        hintConstraint(ids),
        JSON.stringify({ message: text, hints: options }),
        signal,
      );
      return answer === undefined ? undefined : parseHintPick(answer, ids);
    },
    async splitLine(text, signal) {
      const answer = await ask(LINE_SYSTEM, lineConstraint, text, signal);
      return answer === undefined ? undefined : parseLineSplit(answer);
    },
    async routeVoice(context, signal) {
      const ids = [
        "none",
        ...(context.boardCanMove ? ["clarify-move"] : []),
        ...context.controls.map(({ id }) => id),
        ...context.moves.map(({ id }) => id),
      ] as const;
      const schema = z.object({ choice: z.enum(ids) }).strict();
      const constraint = {
        type: "object",
        properties: { choice: { type: "string", enum: ids } },
        required: ["choice"],
        additionalProperties: false,
      };
      const answer = await ask(
        VOICE_SYSTEM,
        constraint,
        JSON.stringify(context),
        signal,
      );
      if (answer === undefined) return undefined;
      try {
        const choice = schema.safeParse(JSON.parse(answer));
        return choice.success ? choice.data.choice : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

// The stronger cloud model through Firebase AI Logic.
export const createFlashQuestionRouter = () => router(flashGenerate(), true);
// Firebase AI Logic hybrid: Nano where Chrome has it, the cloud elsewhere.
export const createNanoQuestionRouter = () => router(hybridGenerate());
