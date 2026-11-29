import { Chess, SQUARES, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  CompareReviewMoves,
  ReviewMoveComparison,
  SelectComparisonTeaching,
} from "../../application/analyze-game/compare-review-moves";
import { reviewRepetitionCount } from "../../domain/analysis/review-repetition";
import { buildGameReplay } from "../../domain/analysis/replay-game";
import type { BoardArrow } from "../../domain/analysis/board-move-cues";
import {
  answerReviewQuestion,
  checkReviewQuestion,
  REVIEW_QUESTION_FALLBACK,
  type InterpretReviewQuestion,
  reviewMove,
  reviewVariation,
  sideName,
  type ReviewQuestionState,
  type ReviewQuestionContext,
} from "../../domain/analysis/review-question";
import { barReading } from "../../domain/game/eval-bar";
import type { GameRecord } from "../../domain/game/types";
import {
  watchCaption,
  watchStop,
  type WatchMarker,
} from "../../domain/session/game-watch";
import { LoadingText } from "../../shared/loading/LoadingState";
import { AskBar } from "../../shared/rook/AskBar";
import { RookSpeechStatus } from "../../shared/rook/RookSpeechStatus";
import { useRookSpeech } from "../../shared/rook/use-rook-speech";
import { RookBubble, RookSays } from "../../shared/rook/RookBubble";
import { RookCharacter } from "../../shared/rook/RookCharacter";
import { RookCompanionPanel } from "../../shared/rook/RookCompanion";
import {
  rookQuestion,
  useRookCompanion,
} from "../../shared/rook/rook-companion-state";
import { Button, Pill, StatRow, StatTile } from "../../shared/ui/primitives";
import { ChessBoard } from "../board/ChessBoard";
import "./game-watch.css";

// What the game's checks have found so far.
export type WatchMarkers =
  | { readonly kind: "checking" }
  | { readonly kind: "ready"; readonly markers: readonly WatchMarker[] }
  | { readonly kind: "failed" };

export type WatchEvaluations =
  | {
      readonly kind: "checking";
      readonly completed: number;
      readonly total: number;
    }
  | { readonly kind: "ready"; readonly evaluations: readonly number[] }
  | { readonly kind: "failed" };

// Where to pick the replay up again: at the moment last tried, or paused on
// the move last analyzed.
export interface WatchResume {
  readonly kind: "marker" | "paused";
  readonly ply: number;
}

type Playback =
  | { readonly kind: "playing"; readonly ply: number }
  | { readonly kind: "paused"; readonly ply: number }
  // At a marker, on the position before the player's move.
  | { readonly kind: "stopped"; readonly marker: WatchMarker }
  // The end of the game is the report.
  | { readonly kind: "ended" };

const STEP_MS = 1_000;

const square = (name: string) => SQUARES.find((entry) => entry === name);

function playedArrow(uci: string): BoardArrow[] {
  const from = square(uci.slice(0, 2));
  const to = square(uci.slice(2, 4));
  return from && to ? [{ from, to, kind: "ghost-missed" }] : [];
}

export function GameWatchScreen({
  game,
  title,
  subtitle,
  opponent,
  markers,
  evaluations,
  resume,
  onTry,
  interpretQuestion,
  compareMoves,
  selectComparisonTeaching,
  onAnalyze,
}: {
  readonly game: GameRecord;
  // "You beat Ahmed".
  readonly title: string;
  readonly subtitle: string;
  readonly opponent: string | undefined;
  readonly markers: WatchMarkers;
  readonly evaluations: WatchEvaluations;
  readonly resume?: WatchResume | undefined;
  readonly interpretQuestion?: InterpretReviewQuestion | undefined;
  readonly compareMoves?: CompareReviewMoves | undefined;
  readonly selectComparisonTeaching?: SelectComparisonTeaching | undefined;
  readonly onTry: (ply: number) => void;
  // Opens the next-move tool on the position shown.
  readonly onAnalyze?: (fen: string, ply: number) => void;
}) {
  const companion = useRookCompanion();
  const replay = useMemo(() => buildGameReplay(game), [game]);
  const total = game.moves.length;
  const found = useMemo(
    () => (markers.kind === "ready" ? markers.markers : []),
    [markers],
  );
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [passed, setPassed] = useState<ReadonlySet<number>>(() => new Set());
  const [playback, setPlayback] = useState<Playback>(() => {
    if (resume === undefined) return { kind: "playing", ply: 0 };
    const marker =
      resume.kind === "marker"
        ? found.find(({ ply }) => ply === resume.ply)
        : undefined;
    if (marker) return { kind: "stopped", marker };
    return {
      kind: "paused",
      ply: Math.max(0, resume.kind === "marker" ? resume.ply - 1 : resume.ply),
    };
  });

  // The marker whose position comes right after `ply`, if not yet seen.
  const stopAfter = (ply: number, seen: ReadonlySet<number>) =>
    found.find((marker) => marker.ply - 1 === ply && !seen.has(marker.ply));

  const [discussion, setDiscussion] = useState<{
    readonly position: ReviewQuestionState;
    readonly question?: string | undefined;
    readonly understood?: string | undefined;
    readonly comparison?: ReviewMoveComparison | undefined;
    readonly comparisonOrigin?:
      | {
          readonly position: ReviewQuestionState;
          readonly question: string;
        }
      | undefined;
    readonly comparisonStep?:
      | {
          readonly side: "played" | "alternative";
          readonly ply: number;
        }
      | undefined;
  }>();
  const request = useRef<AbortController | undefined>(undefined);
  const [readingQuestion, setReadingQuestion] = useState(false);

  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (playback.kind !== "playing") return;
    const timer = window.setTimeout(() => {
      const next = playback.ply + 1;
      if (next > total) {
        setPlayback({ kind: "ended" });
        return;
      }
      const marker = found.find(
        (entry) => entry.ply - 1 === next && !passed.has(entry.ply),
      );
      setPlayback(
        marker ? { kind: "stopped", marker } : { kind: "playing", ply: next },
      );
    }, STEP_MS / speed);
    return () => {
      window.clearTimeout(timer);
    };
  }, [playback, speed, passed, found, total]);

  if (!replay.ok) return <p role="alert">{replay.message}</p>;
  const { frames } = replay;

  const ply =
    playback.kind === "ended"
      ? total
      : playback.kind === "stopped"
        ? playback.marker.ply - 1
        : playback.ply;
  const frame = frames[ply];
  const previousFrame = frames[ply - 1];
  const canAsk = frame && playback.kind === "paused";
  const position = canAsk
    ? (discussion?.position ?? { fen: frame.fen })
    : undefined;
  const chess = position ? new Chess(position.fen) : undefined;
  const viewer =
    game.playerColor === "white"
      ? "w"
      : game.playerColor === "black"
        ? "b"
        : undefined;
  const legal =
    chess && position?.selected
      ? chess.moves({ square: position.selected, verbose: true })
      : [];
  const marks = position?.showEvidence ? position.evidence : undefined;
  const variation = position?.move;
  const showWhy = position?.evidence !== undefined && !position.showEvidence;
  const comparison = discussion?.comparison;
  const comparisonStep = discussion?.comparisonStep;
  const canReset =
    variation !== undefined || marks !== undefined || comparison !== undefined;
  const wins = found.filter(({ kind }) => kind === "win");
  const misses = found.filter(({ kind }) => kind === "miss");
  const counts =
    markers.kind === "ready"
      ? `★ ${String(wins.length)} · ${String(misses.length)} missed`
      : markers.kind === "checking"
        ? "Finding your moments…"
        : "Moments unavailable";

  function cancelQuestion() {
    request.current?.abort();
    request.current = undefined;
    setReadingQuestion(false);
  }

  function updateDiscussion(next?: ReviewQuestionState) {
    cancelQuestion();
    setDiscussion((current) =>
      next === undefined
        ? undefined
        : current?.position.fen === next.fen &&
            current.position.answer === next.answer
          ? { ...current, position: next }
          : { position: next },
    );
  }

  function displayAnswer(
    next: ReviewQuestionState,
    question: string,
    understood?: string,
  ) {
    setDiscussion((current) => {
      const samePosition =
        current?.position.fen === next.fen &&
        current.position.previewMoves === next.previewMoves;
      return {
        ...(samePosition ? current : undefined),
        position: next,
        question,
        understood,
      };
    });
  }

  function returnToComparison() {
    const origin = discussion?.comparisonOrigin;
    if (!comparison || !origin) return;
    cancelQuestion();
    setDiscussion({
      ...discussion,
      comparisonStep: undefined,
      position: {
        ...origin.position,
        concept: undefined,
        answer: comparison.summary,
        evidence: undefined,
        showEvidence: false,
      },
      question: origin.question,
      understood: "Gemini Flash understood",
    });
  }

  async function askQuestion(
    input: string,
    source: ReviewQuestionContext["source"],
  ) {
    if (!frame || !position || !chess) return;
    cancelQuestion();
    const text = input.slice(0, 500);
    if (
      comparisonStep &&
      /^(?:back to (?:the )?comparison)[.!?]?$/i.test(text.trim())
    ) {
      returnToComparison();
      return;
    }
    const local = answerReviewQuestion(position, frame.fen, text, viewer);
    const fallback = local ?? {
      ...position,
      answer: REVIEW_QUESTION_FALLBACK,
      evidence: undefined,
      showEvidence: false,
    };
    if (
      (local && (!local.awaitingPin || !position.pinSubject)) ||
      !navigator.onLine ||
      !interpretQuestion
    ) {
      displayAnswer(fallback, text);
      return;
    }

    const pending = new AbortController();
    const signal = AbortSignal.any([
      pending.signal,
      AbortSignal.timeout(20_000),
    ]);
    request.current = pending;
    const isCurrent = () =>
      !pending.signal.aborted && request.current === pending;
    setReadingQuestion(true);
    const recordedMove =
      frame.lastMoveUci && previousFrame
        ? { fenBefore: previousFrame.fen, uci: frame.lastMoveUci }
        : undefined;
    const move = reviewMove(position, recordedMove);
    const shownMoves = compareMoves ? chess.moves({ verbose: true }) : [];
    const comparisonMoves =
      move && compareMoves
        ? new Chess(move.before)
            .moves({ verbose: true })
            .map(({ lan, san }) => ({ uci: lan, san }))
        : undefined;
    const action = await interpretQuestion(
      {
        text,
        source,
        fen: position.fen,
        sideToMove: sideName(chess.turn()),
        playerSide: viewer ? sideName(viewer) : undefined,
        branch: position.move ? "preview" : "replay",
        replayPly: ply,
        lastMoveSan: move?.san,
        comparisonMoves,
        shownMoves: shownMoves.map(({ lan, san }) => ({ uci: lan, san })),
        selectedSquare: position.selected,
        referencedPinSubject: position.pinSubject,
        referencedConcept: position.concept,
        comparisonSteps: comparison
          ? (["played", "alternative"] as const).flatMap((branch) =>
              comparison[branch].frames.map(({ caption, moveUci }, index) => ({
                branch,
                step: index + 1,
                san: comparison[branch].moves[index]?.san ?? moveUci,
                caption,
              })),
            )
          : undefined,
        previousTurn:
          discussion?.question && position.answer
            ? { text: discussion.question, answer: position.answer }
            : undefined,
      },
      signal,
    ).catch(() => undefined);
    if (!isCurrent()) return;
    if (action?.action === "show-comparison-step") {
      if (!showComparison(action.branch, action.step - 1, text)) {
        cancelQuestion();
        setDiscussion({
          ...discussion,
          position: {
            ...position,
            answer: comparison
              ? "Choose either checked line below and step through it with me."
              : REVIEW_QUESTION_FALLBACK,
          },
          question: text,
          understood: undefined,
        });
      }
      return;
    }

    if (action?.action === "inspect-repetition") {
      const count = reviewRepetitionCount(
        frames,
        ply,
        position.fen,
        position.previewMoves ?? [],
      );
      cancelQuestion();
      setDiscussion({
        ...discussion,
        position: {
          ...position,
          concept: undefined,
          answer:
            count === undefined
              ? "I couldn't check the move history for this position."
              : `This position has occurred ${String(count)} ${count === 1 ? "time" : "times"} in this line.${
                  count >= 3 ? " That reaches threefold repetition." : ""
                }`,
        },
        question: text,
        understood: count === undefined ? undefined : "Gemini Flash understood",
      });
      return;
    }

    const compares =
      action?.action === "compare-move" ||
      action?.action === "compare-position";
    const first =
      action?.action === "compare-position"
        ? shownMoves.find(({ lan }) => lan === action.firstUci)
        : move;
    const second =
      action?.action === "compare-position"
        ? action.secondUci
        : action?.action === "compare-move"
          ? action.alternativeUci
          : undefined;
    const compared =
      !signal.aborted && compares && first
        ? await compareMoves?.(first, second, signal).catch(() => undefined)
        : undefined;
    if (!isCurrent()) return;

    const preferredLine = compares ? action.preferredLine : undefined;
    const preferredTeaching = compared?.teachingOptions.find(
      (option) =>
        option.branch === preferredLine &&
        (option.branch === "played" || second !== undefined),
    );
    const focus =
      !preferredTeaching &&
      compared &&
      compared.teachingOptions.length > 1 &&
      !signal.aborted
        ? await selectComparisonTeaching?.(
            text,
            compared.teachingOptions,
            signal,
          ).catch(() => undefined)
        : undefined;
    if (!isCurrent()) return;
    const teaching =
      preferredTeaching ??
      compared?.teachingOptions.find((option) => option.focus === focus);
    const taught =
      compared && teaching
        ? { ...compared, summary: teaching.explanation }
        : compared;
    request.current = undefined;
    setReadingQuestion(false);

    if (compares) {
      setDiscussion({
        position: {
          ...position,
          concept: undefined,
          answer:
            taught?.summary ??
            "I couldn’t verify both moves from the same position. The replay is ready to continue.",
          evidence: undefined,
          showEvidence: false,
        },
        question: text,
        comparison: taught,
        comparisonOrigin: compared ? { position, question: text } : undefined,
        understood: compared ? "Gemini Flash understood" : undefined,
      });
      return;
    }

    const checked =
      action && checkReviewQuestion(position, action, recordedMove);
    displayAnswer(
      checked ?? fallback,
      text,
      checked ? "Gemini Flash understood" : undefined,
    );
  }

  function showComparison(
    side: "played" | "alternative",
    ply: number,
    question?: string,
  ) {
    if (!position || !discussion || !comparison) return false;
    const frame = comparison[side].frames[ply];
    const move = comparison[side].moves[ply];
    if (!frame || !move) return false;

    const origin = discussion.comparisonOrigin?.position;
    const history = origin?.previewMoves ?? [];
    const first = comparison[side].moves[0];
    const prefixLength =
      origin?.fen === first?.before
        ? history.length
        : history.findIndex((step) => step.before === first?.before);
    const previewMoves = [
      ...history.slice(0, Math.max(0, prefixLength)),
      ...comparison[side].moves.slice(0, ply),
    ];
    cancelQuestion();
    setDiscussion({
      ...discussion,
      ...(question ? { question, understood: "Gemini Flash understood" } : {}),
      comparisonStep: { side, ply },
      position: {
        ...reviewVariation({ fen: move.before, previewMoves }, move),
        answer: frame.caption,
        evidence: {
          squares: frame.outlines.map(({ square }) => square),
          arrows: frame.arrows,
        },
      },
    });
    return true;
  }

  function selectBoardSquare(target: Square) {
    if (!position || !chess || !frame) return;
    const piece = chess.get(target);
    if (
      position.awaitingPin &&
      piece &&
      piece.type !== "k" &&
      (position.awaitingPin.piece === undefined ||
        position.awaitingPin.piece === piece.type)
    ) {
      updateDiscussion(
        answerReviewQuestion(
          { ...position, selected: target },
          frame.fen,
          target,
          viewer,
        ),
      );
      return;
    }
    const moves = legal.filter(({ to }) => to === target);
    const [move] = moves;
    if (move && moves.length === 1) {
      updateDiscussion(reviewVariation(position, move));
    } else if (moves.length > 1) {
      updateDiscussion({
        ...position,
        answer: "Name which piece to promote to, for example e8=Q.",
      });
    } else {
      updateDiscussion({
        ...position,
        selected:
          chess.get(target) && position.selected !== target
            ? target
            : undefined,
      });
    }
  }

  function stopAt(marker: WatchMarker) {
    updateDiscussion(undefined);
    setPlayback({ kind: "stopped", marker });
  }
  function keepWatching(marker: WatchMarker) {
    updateDiscussion(undefined);
    setPassed((seen) => new Set([...seen, marker.ply]));
    setPlayback({ kind: "playing", ply: marker.ply - 1 });
  }
  function restart() {
    updateDiscussion(undefined);
    setPassed(new Set());
    const marker = stopAfter(0, new Set());
    setPlayback(
      marker ? { kind: "stopped", marker } : { kind: "playing", ply: 0 },
    );
  }
  const nextMarker = found.find((marker) => marker.ply - 1 > ply);

  const timeline = (
    <Timeline
      total={total}
      ply={ply}
      markers={found}
      evaluations={evaluations}
      onMarker={stopAt}
    />
  );

  if (playback.kind === "ended")
    return (
      <div className="game-watch game-watch--report">
        <h1 className="game-watch__result">
          {title}
          <small>{subtitle}</small>
        </h1>
        {timeline}
        <StatRow>
          <StatTile value={`★ ${String(wins.length)}`} label="taken" />
          <StatTile value={misses.length} label="missed" />
          <StatTile value={Math.ceil(total / 2)} label="moves" />
        </StatRow>
        <section aria-labelledby="game-watch-moments">
          <h2 id="game-watch-moments" className="game-watch__label">
            Your moments
          </h2>
          {markers.kind === "checking" ? (
            <p role="status">
              <LoadingText rook>Rook is still checking this game</LoadingText>
            </p>
          ) : found.length === 0 ? (
            <p className="game-watch__quiet">
              {markers.kind === "failed"
                ? "Rook couldn't check this game. Open it again to retry."
                : "Nothing here needed a second look."}
            </p>
          ) : (
            <ol className="game-watch__moments">
              {found.map((marker) => (
                <li key={marker.ply}>
                  <button
                    type="button"
                    onClick={() => {
                      onTry(marker.ply);
                    }}
                  >
                    <span
                      className={`game-watch__dot game-watch__dot--${marker.kind}`}
                      aria-hidden="true"
                    >
                      {marker.kind === "win" ? "★" : ""}
                    </span>
                    <span className="game-watch__moment">
                      {marker.moveLabel} · {marker.san}
                      <small>
                        {marker.kind === "win"
                          ? "A chance you took"
                          : "Something stronger was here"}
                      </small>
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
        <Button wide onClick={restart}>
          Watch again
        </Button>
      </div>
    );

  const stopped = playback.kind === "stopped" ? playback.marker : undefined;
  const rookMood = stopped ? (stopped.kind === "win" ? "warm" : "hmm") : "idle";
  const played = game.moves.find((move) => move.ply === ply);
  const evaluation =
    evaluations.kind === "ready" ? evaluations.evaluations[ply] : undefined;
  // The side that made the move shown: the side to move before it.
  const mover = frames[ply - 1]?.fen.split(" ")[1];
  const caption = stopped
    ? watchStop({
        marker: stopped,
        previousSan: frame?.lastMoveSan ?? undefined,
        opponent,
      })
    : played
      ? watchCaption({
          san: played.san,
          byPlayer: (mover === "w") === (game.playerColor === "white"),
          opponent,
        })
      : "Here's how the game went.";

  return (
    <div className="game-watch board-split">
      <div className="board-split__main">
        <h1 className="game-watch__title">
          {title}
          <small>
            {stopped
              ? `${stopped.moveLabel} · ${game.playerColor === "black" ? "Black" : "White"} to move`
              : subtitle}
          </small>
        </h1>
        <ChessBoard
          fen={position?.fen ?? frame?.fen}
          label={`${title}, after ${String(ply)} moves${chess ? `${variation ? ", preview" : ""}. ${sideName(chess.turn())} to move` : ""}`}
          orientation={game.playerColor ?? "white"}
          lastMoveUci={variation?.lan ?? frame?.lastMoveUci}
          selectedSquare={position?.selected ?? null}
          legalTargets={legal.map(({ to }) => to)}
          onSquareSelect={canAsk ? selectBoardSquare : null}
          outlines={(marks?.squares ?? []).map((square) => ({
            square,
            tone: "coral",
          }))}
          animateMove
          extraArrows={
            marks?.arrows ??
            (stopped?.kind === "miss" && !variation
              ? playedArrow(
                  game.moves.find((move) => move.ply === stopped.ply)?.uci ??
                    "",
                )
              : [])
          }
          previewTag={
            stopped?.kind === "miss" ? `You played ${stopped.san}` : undefined
          }
          balance={
            variation || evaluation === undefined
              ? "reserved"
              : barReading({ kind: "estimate", whiteCentipawns: evaluation })
          }
        />
      </div>
      <div className="board-split__aside">
        {timeline}
        <div className="game-watch__caption">
          <span>
            {ply === 0 ? "Start" : `Move ${String(Math.ceil(ply / 2))}`}
          </span>
          <span>{variation ? "Preview · not played" : counts}</span>
        </div>
        <RookSays>
          {!companion && <RookCharacter mood={rookMood} />}
          <RookBubble
            understood={readingQuestion ? undefined : discussion?.understood}
          >
            {readingQuestion
              ? "Checking your question…"
              : (position?.answer ?? caption)}
          </RookBubble>
        </RookSays>
        {position && frame && (
          <>
            {(showWhy || canReset) && (
              <div className="game-watch__choices">
                {showWhy && (
                  <Pill
                    onClick={() => {
                      updateDiscussion({ ...position, showEvidence: true });
                    }}
                  >
                    Show why
                  </Pill>
                )}
                {canReset && (
                  <Pill
                    onClick={() => {
                      updateDiscussion(undefined);
                    }}
                  >
                    ↺ Reset to replay
                  </Pill>
                )}
              </div>
            )}
            {comparison && (
              <div
                className="game-watch__choices"
                role="group"
                aria-label="Compare moves"
              >
                <Pill
                  aria-pressed={comparisonStep?.side === "played"}
                  onClick={() => {
                    showComparison("played", 0);
                  }}
                >
                  See {comparison.played.san}
                </Pill>
                <Pill
                  aria-pressed={comparisonStep?.side === "alternative"}
                  onClick={() => {
                    showComparison("alternative", 0);
                  }}
                >
                  See {comparison.alternative.san}
                </Pill>
                {comparisonStep &&
                  comparisonStep.ply + 1 <
                    comparison[comparisonStep.side].frames.length && (
                    <Pill
                      onClick={() => {
                        showComparison(
                          comparisonStep.side,
                          comparisonStep.ply + 1,
                        );
                      }}
                    >
                      Next comparison move
                    </Pill>
                  )}
                {comparisonStep && discussion.comparisonOrigin && (
                  <Pill onClick={returnToComparison}>Back to comparison</Pill>
                )}
              </div>
            )}
            <RookCompanionPanel
              mood={rookMood}
              prompt={rookQuestion(position.answer ?? caption)}
              keepMounted={false}
            >
              <ReplayAsk
                key={`${String(ply)}:${position.fen}`}
                onQuestion={(text, source) => {
                  void askQuestion(text, source);
                }}
              />
            </RookCompanionPanel>
          </>
        )}
        {stopped ? (
          <div
            className="game-watch__choices"
            role="group"
            aria-label="This moment"
          >
            <Button
              onClick={() => {
                onTry(stopped.ply);
              }}
            >
              Try it
            </Button>
            <Pill
              onClick={() => {
                keepWatching(stopped);
              }}
            >
              Keep watching
            </Pill>
          </div>
        ) : (
          <div
            className="game-watch__controls"
            role="group"
            aria-label="Playback"
          >
            <Pill aria-label="Watch from the start" onClick={restart}>
              ⏮
            </Pill>
            <Pill
              aria-label={playback.kind === "playing" ? "Pause" : "Play"}
              onClick={() => {
                updateDiscussion(undefined);
                setPlayback(
                  playback.kind === "playing"
                    ? { kind: "paused", ply }
                    : { kind: "playing", ply },
                );
              }}
            >
              {playback.kind === "playing" ? "⏸" : "▶"}
            </Pill>
            <Pill
              aria-label={`Speed ${String(speed)}×`}
              onClick={() => {
                setSpeed(speed === 1 ? 2 : 1);
              }}
            >
              {speed}×
            </Pill>
            <Pill
              disabled={nextMarker === undefined}
              onClick={() => {
                if (nextMarker) stopAt(nextMarker);
                else setPlayback({ kind: "ended" });
              }}
            >
              ⏭ Next moment
            </Pill>
          </div>
        )}
        {playback.kind === "paused" && frame && onAnalyze && !variation && (
          <Button
            variant="ghost"
            onClick={() => {
              onAnalyze(frame.fen, ply);
            }}
          >
            Analyze this position
          </Button>
        )}
      </div>
    </div>
  );
}

function ReplayAsk({
  onQuestion,
}: {
  readonly onQuestion: (
    text: string,
    source: ReviewQuestionContext["source"],
  ) => void;
}) {
  const voice = useRookSpeech((text) => {
    onQuestion(text, "spoken");
  });
  const listening = voice.state.status === "listening";
  return (
    <div className="rook-speech-dock">
      <RookSpeechStatus voice={voice} />
      <AskBar
        mode="offline"
        placeholder="Ask about this position…"
        onAsk={(text) => {
          voice.cancel();
          onQuestion(text, "typed");
        }}
        onMic={() => {
          if (listening) voice.stop();
          else void voice.start();
        }}
        listening={listening}
      />
    </div>
  );
}

// The game's evaluation line, the report's graph, with the moments on it.
function Timeline({
  total,
  ply,
  markers,
  evaluations,
  onMarker,
}: {
  readonly total: number;
  readonly ply: number;
  readonly markers: readonly WatchMarker[];
  readonly evaluations: WatchEvaluations;
  readonly onMarker: (marker: WatchMarker) => void;
}) {
  const at = (index: number) => (index / Math.max(1, total)) * 100;
  // White's advantage is up, capped at three pawns either way.
  const y = (cp: number) => 23 - (Math.max(-600, Math.min(600, cp)) / 600) * 19;
  const points =
    evaluations.kind === "ready"
      ? evaluations.evaluations
          .map((cp, index) => `${String(at(index) * 2.8)},${String(y(cp))}`)
          .join(" ")
      : undefined;
  return (
    <div className="game-watch__timeline">
      <svg
        viewBox="0 0 280 46"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          evaluations.kind === "ready"
            ? "Stockfish's evaluation through the game. White's advantage is above the line."
            : evaluations.kind === "checking"
              ? `Stockfish is checking the game: ${String(evaluations.completed)} of ${String(evaluations.total)} positions.`
              : "The evaluation is unavailable."
        }
      >
        <line className="game-watch__axis" x1="0" x2="280" y1="23" y2="23" />
        {points && (
          <>
            <polygon
              className="game-watch__area"
              points={`0,23 ${points} 280,23`}
            />
            <polyline className="game-watch__line" points={points} />
          </>
        )}
      </svg>
      <span
        className="game-watch__head"
        style={{ left: `${String(at(ply))}%` }}
        aria-hidden="true"
      />
      {markers.map((marker) => (
        <button
          key={marker.ply}
          type="button"
          className={`game-watch__marker game-watch__marker--${marker.kind}`}
          style={{ left: `${String(at(marker.ply - 1))}%` }}
          aria-label={`${marker.moveLabel}: ${marker.kind === "win" ? "a chance you took" : "a chance you missed"}`}
          onClick={() => {
            onMarker(marker);
          }}
        >
          <span aria-hidden="true">{marker.kind === "win" ? "★" : ""}</span>
        </button>
      ))}
    </div>
  );
}
