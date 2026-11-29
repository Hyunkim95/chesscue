import { Chess, type Color, type Move } from "chess.js";

import {
  lineStoryboard,
  type StoryFrame,
} from "../../domain/analysis/line-storyboard";
import {
  explainAllowedLine,
  explainMissedLine,
} from "../../domain/analysis/explain-miss";
import type { ComparisonBranch } from "../../domain/analysis/review-question";
import { REVIEW_MOVE_TOLERANCE_CP } from "../../domain/analysis/review-training";
import type { AnalysisCandidate, AnalysisEngine } from "./analysis-engine";

const TIME_BUDGET_MS = 2_000;
const DEPTH = 14;

export interface CheckedReviewLine {
  readonly san: string;
  readonly moves: readonly Move[];
  readonly frames: readonly StoryFrame[];
}

export interface ComparisonTeachingOption {
  readonly focus: "stronger-line" | "weaker-line";
  readonly branch: ComparisonBranch;
  readonly explanation: string;
}

export type SelectComparisonTeaching = (
  question: string,
  options: readonly ComparisonTeachingOption[],
  signal: AbortSignal,
) => Promise<ComparisonTeachingOption["focus"] | undefined>;

export interface ReviewMoveComparison {
  readonly played: CheckedReviewLine;
  readonly alternative: CheckedReviewLine;
  readonly summary: string;
  readonly teachingOptions: readonly ComparisonTeachingOption[];
}

export type CompareReviewMoves = (
  move: Move,
  alternativeUci: string | undefined,
  signal: AbortSignal,
) => Promise<ReviewMoveComparison | undefined>;

function checkedLine(
  root: string,
  candidate: AnalysisCandidate,
  viewer: Color,
) {
  const board = new Chess(root);
  const moves: Move[] = [];
  try {
    for (const uci of candidate.principalVariation) {
      if (board.isGameOver()) return undefined;
      const move = board.move(uci);
      if (move.lan !== uci) return undefined;
      moves.push(move);
    }
  } catch {
    return undefined;
  }
  const [first] = moves;
  if (first?.lan !== candidate.uci) return undefined;
  const story = lineStoryboard(root, candidate.principalVariation, viewer);
  const terminal =
    story.length === moves.length
      ? board.isCheckmate()
        ? "checkmate"
        : board.isStalemate()
          ? "stalemate"
          : undefined
      : undefined;
  const frames = terminal
    ? story.map((frame, index) =>
        index === story.length - 1
          ? {
              ...frame,
              caption: `${moves[index]?.san ?? first.san} ends in ${terminal}.`,
            }
          : frame,
      )
    : story;
  return { san: first.san, moves, frames, terminal };
}

export async function compareReviewMoves(
  engine: AnalysisEngine,
  move: Move,
  proposed: string | undefined,
  signal: AbortSignal,
  viewer = move.color,
): Promise<ReviewMoveComparison | undefined> {
  const cancelled = () => signal.aborted;
  const root = move.before;
  const choices = new Chess(root).moves({ verbose: true });
  if (
    choices.length < 2 ||
    !choices.some(({ lan }) => lan === move.lan) ||
    (proposed !== undefined &&
      (proposed === move.lan || !choices.some(({ lan }) => lan === proposed)))
  )
    return undefined;

  const ready = await engine.initialize(signal);
  if (!ready.ok || cancelled()) return undefined;
  const request = {
    fen: root,
    timeBudgetMs: TIME_BUDGET_MS,
    depth: DEPTH,
    multiPv: 2,
    signal,
  };
  let alternativeUci = proposed;
  if (alternativeUci === undefined) {
    const discovered = await engine.analyze(request);
    if (!discovered.ok) return undefined;
    alternativeUci = discovered.value.candidates.find(
      ({ uci }) => uci !== move.lan && choices.some(({ lan }) => lan === uci),
    )?.uci;
  }
  if (!alternativeUci || cancelled()) return undefined;
  const result = await engine.analyze({
    ...request,
    searchMoves: [move.lan, alternativeUci],
  });
  if (!result.ok || cancelled()) return undefined;

  const playedScore = result.value.candidates.find(
    ({ uci }) => uci === move.lan,
  );
  const alternativeScore = result.value.candidates.find(
    ({ uci }) => uci === alternativeUci,
  );
  if (
    !playedScore ||
    !alternativeScore ||
    playedScore.depth <= 0 ||
    playedScore.depth !== alternativeScore.depth ||
    !Number.isFinite(playedScore.evaluationCpFromSideToMove) ||
    !Number.isFinite(alternativeScore.evaluationCpFromSideToMove)
  )
    return undefined;

  const played = checkedLine(root, playedScore, viewer);
  const alternative = checkedLine(root, alternativeScore, viewer);
  if (!played || !alternative) return undefined;

  const describe = (line: NonNullable<ReturnType<typeof checkedLine>>) =>
    line.terminal
      ? `${line.moves.map(({ san }) => san).join(", ")} ends in ${line.terminal}.`
      : line.frames[0]?.caption;
  const ends = [describe(played), describe(alternative)]
    .filter(Boolean)
    .join(" ");
  const gap =
    alternativeScore.evaluationCpFromSideToMove -
    playedScore.evaluationCpFromSideToMove;
  const similar = Math.abs(gap) <= REVIEW_MOVE_TOLERANCE_CP;
  const stronger = gap > 0 ? alternative : played;
  const weaker = gap > 0 ? played : alternative;
  const verdict = similar
    ? "Stockfish scored the two moves similarly."
    : `Stockfish preferred ${stronger.san}.`;
  const tactic =
    similar || (played.terminal && alternative.terminal)
      ? undefined
      : explainMissedLine({
          fen: root,
          line: stronger.frames.map(({ moveUci }) => moveUci),
        });

  const payoff = tactic?.focusText ?? tactic?.text;
  const refutation =
    !similar && viewer === move.color && payoff
      ? explainAllowedLine({
          fen: root,
          line: weaker.frames.map(({ moveUci }) => moveUci),
        })
      : undefined;
  const missed = refutation?.focusText ?? refutation?.text;
  const teachingOptions: readonly ComparisonTeachingOption[] =
    payoff && missed
      ? [
          {
            focus: "stronger-line",
            branch: gap > 0 ? "alternative" : "played",
            explanation: payoff,
          },
          {
            focus: "weaker-line",
            branch: gap > 0 ? "played" : "alternative",
            explanation: missed,
          },
        ]
      : [];
  return {
    played,
    alternative,
    teachingOptions,
    summary:
      played.terminal && alternative.terminal
        ? ends
        : `${verdict} ${tactic?.focusText ?? tactic?.text ?? ends}`.trim(),
  };
}
