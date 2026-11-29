import {
  isPracticeGoal,
  practiceControls,
  readPracticeGoal,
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

const labelOf = (goal: PracticeGoal) =>
  practiceControls.find(({ id }) => id === goal)?.label ?? goal;

// The short name in "… understood · calculating".
const SHORT: Record<PracticeGoal, string> = {
  pick: "something to practise",
  calculate: "calculating",
  danger: "what's in danger",
  blindfold: "blindfold",
  play: "a game",
  import: "import games",
  progress: "progress",
};

// Where "I don't know what to practise" or "I'm bad at calculating" takes
// the player. Code reads clear wording first; otherwise the on-device model
// (the cloud where Chrome has none) picks one destination from a closed
// list, and code acts on it.
export async function routePractice({
  text,
  online,
  device,
  cloud,
  signal,
}: {
  readonly text: string;
  readonly online: boolean;
  readonly device: QuestionRouter | undefined;
  readonly cloud: QuestionRouter | undefined;
  readonly signal: AbortSignal;
}): Promise<PracticeOutcome> {
  const read = readPracticeGoal(text);
  if (read)
    return {
      kind: "act",
      goal: read,
      understood: `Rook understood · ${SHORT[read]}`,
    };
  const context = {
    text,
    caption: "What would you like to work on?",
    boardCanMove: false,
    controls: practiceControls,
    moves: [],
  };
  for (const router of online ? [device, cloud] : [device]) {
    if (!router?.routeVoice || signal.aborted) continue;
    const choice = await router.routeVoice(context, signal);
    if (choice === undefined || !isPracticeGoal(choice)) continue;
    const understood = `${router.model} understood · ${SHORT[choice]}`;
    return online
      ? { kind: "act", goal: choice, understood }
      : { kind: "confirm", goal: choice, label: labelOf(choice), understood };
  }
  return { kind: "unrouted" };
}
