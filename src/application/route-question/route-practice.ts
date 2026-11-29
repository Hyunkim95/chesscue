import {
  isPracticeGoal,
  practiceControls,
  readPracticeGoal,
  todayPracticePlaybook,
  type PracticeGoal,
} from "../../domain/session/practice-goal";
import type { QuestionRouter } from "./question-router";

export type PracticeOutcome =
  | {
      readonly kind: "act";
      readonly goal: PracticeGoal;
      readonly understood: string;
    }
  | {
      // A model read the words offline: Rook asks before acting.
      readonly kind: "confirm";
      readonly goal: PracticeGoal;
      readonly label: string;
      readonly understood: string;
    }
  | { readonly kind: "unrouted" };

const unrouted = { kind: "unrouted" } as const;

// Where "I don't know what to practise" or "I'm bad at calculating" takes
// the player. Code reads clear wording first; otherwise the on-device model
// (the cloud where Chrome has none) picks one destination from a closed
// list, and code acts on it.
export async function routePractice({
  text,
  online,
  routers,
  signal,
}: {
  readonly text: string;
  readonly online: boolean;
  readonly routers: () => Promise<{
    readonly device?: QuestionRouter | undefined;
    readonly cloud?: QuestionRouter | undefined;
  }>;
  readonly signal: AbortSignal;
}): Promise<PracticeOutcome> {
  if (signal.aborted) return unrouted;

  const { actions } = todayPracticePlaybook;
  const read = readPracticeGoal(text);
  if (read)
    return {
      kind: "act",
      goal: read,
      understood: `Rook understood · ${actions[read].summary}`,
    };
  const context = {
    text,
    caption:
      "Today. Choose a listed goal only if it fulfils the request. Choose none when a requested topic or action is unavailable. A named practice topic is not a request for an arbitrary puzzle.",
    boardCanMove: false,
    controls: practiceControls,
    moves: [],
  };
  async function readWithModels(): Promise<PracticeOutcome> {
    const { device, cloud } = await routers();
    for (const router of online ? [device, cloud] : [device]) {
      if (signal.aborted) break;
      if (!router?.routeVoice) continue;
      const choice = await router
        .routeVoice(context, signal)
        .catch(() => undefined);
      signal.throwIfAborted();
      if (choice === undefined || !isPracticeGoal(choice)) continue;
      const { label, summary } = actions[choice];
      const understood = `${router.model} understood · ${summary}`;
      return online
        ? { kind: "act", goal: choice, understood }
        : { kind: "confirm", goal: choice, label, understood };
    }
    return unrouted;
  }

  // A browser model can fail to settle after its signal aborts. Let the UI
  // recover at the deadline without applying a later result from that turn.
  let abort: (() => void) | undefined;
  const stopped = new Promise<PracticeOutcome>((resolve) => {
    abort = () => {
      resolve(unrouted);
    };
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([
      readWithModels().catch(() => unrouted),
      stopped,
    ]);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
  }
}
