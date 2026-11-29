import {
  IMPORT_USERNAMES_KEY,
  readImportUsernames,
} from "../../infrastructure/persistence/import-usernames";
import type { GameSite } from "../../extension/external-game";
import {
  LoadingState,
  PositionLoading,
} from "../../shared/loading/LoadingState";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  explainWhy,
  type WhyWriter,
} from "../../application/explain-why/explain-why";
import { checkTry } from "../../application/run-moment/check-try";
import { momentRecord } from "../../application/run-moment/moment-record";
import { pickHint } from "../../application/route-question/pick-hint";
import { readDanger } from "../../application/route-question/read-danger";
import { routeNanoFirst } from "../../application/route-question/route-nano-first";
import { routePractice } from "../../application/route-question/route-practice";
import { routeQuestion } from "../../application/route-question/route-question";
import {
  todayPracticePlaybook,
  type PracticeGoal,
} from "../../domain/session/practice-goal";
import type { QuestionRouter } from "../../application/route-question/question-router";
import type { LineSplitPort } from "../../application/run-moment/read-line";
import type { WhyInput } from "../../domain/analysis/why-packet";
import {
  lineStoryboard,
  tacticFrame,
} from "../../domain/analysis/line-storyboard";
import type { ObservedMove } from "../../domain/curriculum/game-drill";
import {
  followUpPackSchema,
  type FollowUpPuzzle,
} from "../../domain/curriculum/follow-up-puzzles";
import { readGoodMove } from "../../domain/curriculum/good-moves";
import { canUse } from "../../domain/entitlements";
import { rankForElo, ranks } from "../../domain/game/rank-path";
import { INITIAL_PLAYER_ELO, type RatingEntry } from "../../domain/game/rating";
import { curriculum } from "../../domain/material/installed-curriculum";
import { dayRecap } from "../../domain/progress/day-recap";
import { deriveProgress } from "../../domain/progress/derive-progress";
import { summarizeSkyGames } from "../../domain/progress/sky-game-review";
import type {
  CurriculumStage,
  MomentAttemptRecord,
  ProgressInput,
} from "../../domain/progress/types";
import { unitHistory } from "../../domain/progress/unit-history";
import { puzzleGoal } from "../../domain/session/moment-goal";
import { recommendedPuzzles } from "../../domain/session/recommended-puzzles";
import { pickToday } from "../../domain/session/today";
import {
  MomentScreen,
  type MomentSpec,
} from "../../features/moment/MomentScreen";
import {
  ProfileScreen,
  type NanoStatus,
} from "../../features/profile/ProfileScreen";
import { rankArt } from "../../features/progression/rank-art";
import { RecapScreen } from "../../features/recap/RecapScreen";
import { recapRookLine } from "../../features/recap/recap-line";
import { SkyScreen } from "../../features/sky/SkyScreen";
import {
  TodayRookConversation,
  TodayScreen,
  type TodayState,
  type TodayTalk,
} from "../../features/today/TodayScreen";
import { detectOnDeviceCapability } from "../../infrastructure/ai/on-device-capability";
import { loadFirebaseClientConfig } from "../../infrastructure/config/firebase-environment";
import { StockfishAnalysisEngine } from "../../infrastructure/engine/stockfish-analysis-engine";
import type { PlayerHistory } from "../../infrastructure/persistence/player-history";
import { AppShell } from "../../shared/navigation/AppShell";
import {
  parentPage,
  returnToParent,
} from "../../shared/navigation/history-entry";
import type { TabId } from "../../shared/navigation/TabBar";
import { NetworkPill } from "../../shared/rook/NetworkPill";
import { useRookCompanion } from "../../shared/rook/rook-companion-state";
import {
  Avatar,
  Pill,
  ProgressDots,
  StreakChip,
  XpChip,
} from "../../shared/ui/primitives";
import puzzlePack from "../../../scripts/material/follow-up-puzzles.generated.json" with { type: "json" };
import { useOpeningReview } from "../use-opening-review";
import type { SnapshotState } from "../use-playing-snapshot";
import {
  gameMomentId,
  momentFromGame,
  momentFromPuzzle,
  type UnitCopy,
} from "./moment-specs";
import type { BoardFirstView } from "./flag";
import { readBar } from "./read-bar";
import type { PositionInput } from "../../domain/analysis/position-packet";
import type { createOpenQuestionWriter } from "../../infrastructure/ai/reasoning-gemini";
import type { answerOpenQuestion } from "../../application/explain-why/explain-reasoning";
import { forgetSavedGeminiKey } from "../../infrastructure/persistence/gemini-key";
import { serialEngine } from "./serial-engine";

const engine = serialEngine(new StockfishAnalysisEngine());
// Whether this build reaches Gemini through Firebase AI Logic at all, read
// from configuration so Firebase stays out of the first load (SLO-014).
const firebaseConfig = loadFirebaseClientConfig();
const cloudConfigured = firebaseConfig.ok && firebaseConfig.value !== null;
const pack = followUpPackSchema.parse(puzzlePack);
const stages: readonly CurriculumStage[] = curriculum.stages.map((stage) => ({
  stageId: stage.id,
  unitIds: stage.units.map(({ id }) => id),
}));
const unitTitles: ReadonlyMap<string, string> = new Map(
  curriculum.stages.flatMap(({ units }) =>
    units.map(({ id, title }) => [id, title]),
  ),
);
const units: ReadonlyMap<string, UnitCopy> = new Map(
  curriculum.stages.flatMap((stage) =>
    stage.units.map(({ id, title, goal }) => [id, { title, goal }]),
  ),
);
const stageTitles: ReadonlyMap<string, string> = new Map(
  curriculum.stages.map(({ id, title }) => [id, title]),
);
const skyStages = curriculum.stages.map((stage) => ({
  stageId: stage.id,
  title: stage.title,
  units: stage.units.map(({ id, title }) => ({ unitId: id, title })),
}));
// The first warm-up: the lowest-rated fork in the offline pack.
const warmUp = pack.puzzles
  .filter(({ unitId }) => unitId === "double-attack")
  .toSorted((a, b) => a.rating - b.rating)[0];
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const VOICE_KEY = "chesscue-rook-voice";
// A library puzzle never claims to come from the player's games.
const PUZZLE_LABEL = "Practice puzzle";
// The last attempts read for each player, so a return from a legacy tab shows
// Today at once while the list refreshes behind it.
const attemptCache = new WeakMap<
  PlayerHistory,
  readonly MomentAttemptRecord[]
>();

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

let routerModule:
  | Promise<{
      readonly flash: () => QuestionRouter | undefined;
      readonly device: QuestionRouter | undefined;
    }>
  | undefined;
// Both run through Firebase AI Logic: the hybrid reader (Nano on the device,
// the cloud elsewhere) is set up once, and Flash is made per question.
async function questionRouters(): Promise<{
  cloud?: QuestionRouter;
  device?: QuestionRouter;
}> {
  routerModule ??= import("../../infrastructure/ai/question-routers").then(
    ({ createFlashQuestionRouter, createNanoQuestionRouter }) => ({
      flash: createFlashQuestionRouter,
      device: createNanoQuestionRouter(),
    }),
  );
  try {
    const { flash, device } = await routerModule;
    const cloud = flash();
    return { ...(cloud ? { cloud } : {}), ...(device ? { device } : {}) };
  } catch {
    routerModule = undefined;
    return {};
  }
}

// "Say your line": the hybrid reader cuts unpunctuated speech into moves
// (Nano on the device, the cloud elsewhere). Code reads every move.
let lastLineModel = "Gemini Nano";
const lineSplitter: LineSplitPort = {
  get model() {
    return lastLineModel;
  },
  async splitLine(text, signal) {
    const { device } = await questionRouters();
    if (!device?.splitLine || signal.aborted) return undefined;
    const parts = await device.splitLine(text, signal);
    lastLineModel = device.model;
    return parts;
  },
};

let whyModule:
  | Promise<{ readonly createFlashWhyWriter: () => WhyWriter | undefined }>
  | undefined;
// Why the solved move is good: Stockfish's searches, Gemini Flash's words on
// Firebase AI Logic, then the checker. undefined keeps the code caption.
async function explainWhyOnline(
  input: WhyInput,
  signal: AbortSignal,
): Promise<string | undefined> {
  whyModule ??= import("../../infrastructure/ai/why-gemini");
  const writer = await whyModule
    .then(({ createFlashWhyWriter }) => createFlashWhyWriter())
    .catch(() => {
      // Loading failed, perhaps offline: try again next time.
      whyModule = undefined;
      return undefined;
    });
  if (!writer) return undefined;
  const result = await explainWhy({
    input,
    analyze: analyzePosition,
    writer,
    signal,
  });
  return result.kind === "written" ? result.text : undefined;
}

let openModules:
  | Promise<
      readonly [
        { readonly createOpenQuestionWriter: typeof createOpenQuestionWriter },
        { readonly answerOpenQuestion: typeof answerOpenQuestion },
      ]
    >
  | undefined;
// An open question while solving: Gemini Flash through Firebase AI Logic,
// from checked facts that never name the answer, then the checker.
// undefined keeps Rook's code answer.
async function answerOpenOnline(
  { text, ...input }: { readonly text: string } & PositionInput,
  signal: AbortSignal,
): Promise<string | undefined> {
  openModules ??= Promise.all([
    import("../../infrastructure/ai/reasoning-gemini"),
    import("../../application/explain-why/explain-reasoning"),
  ]);
  try {
    const [writers, reasoning] = await openModules;
    const writer = writers.createOpenQuestionWriter();
    if (!writer) return undefined;
    const result = await reasoning.answerOpenQuestion({
      input,
      question: text,
      frames: [],
      analyze: analyzePosition,
      writer,
      signal,
    });
    return result.kind === "written" ? result.text : undefined;
  } catch {
    openModules = undefined;
    return undefined;
  }
}

function analyzePosition(fen: string, multiPv: number, signal: AbortSignal) {
  return engine.analyze({
    fen,
    multiPv,
    depth: 14,
    timeBudgetMs: 2_000,
    signal,
  });
}

function puzzlePrompt(id: string): string {
  const puzzle = pack.puzzles.find((entry) => entry.id === id);
  return puzzle
    ? puzzleGoal(puzzle.fen, puzzle.solution).prompt
    : "Is there something here?";
}

type TeachingTactic = NonNullable<ReturnType<typeof tacticFrame>>["kind"];

function opensWithTactic(
  fen: string,
  firstMove: string | undefined,
  motif: TeachingTactic,
): boolean {
  const turn = fen.split(" ")[1] === "b" ? "b" : "w";
  return (
    firstMove !== undefined && tacticFrame(fen, firstMove, turn)?.kind === motif
  );
}

function practisesTactic(position: MomentSpec, motif: TeachingTactic): boolean {
  if (position.danger || position.goal.kind !== "material") return false;
  if (opensWithTactic(position.fen, position.bestUci, motif)) return true;
  if (!position.calculate) return false;
  return lineStoryboard(position.fen, position.solutionLine.slice(0, 5)).some(
    (step, index, steps) => {
      const previous = steps[index - 1];
      return (
        step.by === "learner" &&
        previous !== undefined &&
        opensWithTactic(previous.fen, step.moveUci, motif)
      );
    },
  );
}

function momentPath(id: string): string {
  return `#moment/${encodeURIComponent(id)}`;
}

function linkedMoment(): string | undefined {
  const [, id] = /^#moment\/(.+)$/.exec(location.hash) ?? [];
  if (id === undefined) return undefined;
  try {
    return decodeURIComponent(id);
  } catch {
    return undefined;
  }
}

// Chances the player took in real games and has since tried from a game's
// replay, so a miss there comes back on Today.
function chancesTried(
  games: readonly ObservedMove[],
  attempts: readonly MomentAttemptRecord[],
): readonly ObservedMove[] {
  const tried = new Set(
    attempts.flatMap(({ source }) =>
      source.kind === "game" ? [`${source.gameId}:${String(source.ply)}`] : [],
    ),
  );
  return games.filter(
    (observed) =>
      observed.outcome === "matched" &&
      tried.has(gameMomentId(observed)) &&
      readGoodMove(observed)?.kind === "tactic",
  );
}

// Plies that count as the opening, as in the game analysis's phases.
const OPENING_PLIES = 20;

export function BoardFirstScreens({
  view,
  navigate,
  history,
  snapshot,
  ratings,
  playerName,
  signedIn,
  onOpenAccount,
  onPlay,
  onGames,
  onImport,
  onImportFrom,
  review,
  reviewHome,
}: {
  readonly view: BoardFirstView;
  readonly reviewHome?: ReactNode;
  readonly review?:
    | {
        readonly position: ObservedMove;
        readonly alternateSide: boolean;
        readonly exitLabel: string;
        readonly onExit: () => void;
        readonly onReplay?: () => void;
        readonly onReport?: () => void;
      }
    | undefined;
  readonly navigate: (view: BoardFirstView, path?: string) => void;
  readonly history: PlayerHistory;
  readonly snapshot: SnapshotState;
  readonly ratings: readonly RatingEntry[];
  readonly playerName: string;
  readonly signedIn: boolean;
  readonly onOpenAccount: () => void;
  readonly onPlay: () => void;
  readonly onGames: () => void;
  readonly onImport: () => void;
  readonly onImportFrom: (site: GameSite) => void;
}) {
  const companion = useRookCompanion();
  const online = useOnline();
  // A key saved by the earlier build is no longer used; remove it.
  useEffect(() => {
    forgetSavedGeminiKey();
  }, []);
  const [attempts, setAttempts] = useState<
    readonly MomentAttemptRecord[] | undefined
  >(() => attemptCache.get(history));
  const [moment, setMoment] = useState<MomentSpec | undefined>();
  const [voice, setVoice] = useState(() => {
    try {
      return localStorage.getItem(VOICE_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Spot the danger reads typed words only with a model ready on the device.
  const [nanoReady, setNanoReady] = useState(false);
  useEffect(() => {
    if (view !== "moment") return;
    let live = true;
    void detectOnDeviceCapability().then((capability) => {
      if (live) setNanoReady(capability.status === "available");
    });
    return () => {
      live = false;
    };
  }, [view]);

  // Profile's "How Rook thinks": whether Nano is in this browser.
  const [nanoStatus, setNanoStatus] = useState<NanoStatus>("checking");
  useEffect(() => {
    if (view !== "profile") return;
    let live = true;
    void detectOnDeviceCapability().then(({ status }) => {
      if (!live) return;
      setNanoStatus(
        status === "available"
          ? "ready"
          : status === "downloadable" || status === "downloading"
            ? "downloadable"
            : "absent",
      );
    });
    return () => {
      live = false;
    };
  }, [view]);

  const [attemptsRevision, setAttemptsRevision] = useState(0);
  useEffect(() => {
    let live = true;
    void history.moments.listAll().then((listed) => {
      if (!live) return;
      const value = listed.ok ? listed.value : [];
      attemptCache.set(history, value);
      setAttempts(value);
    });
    return () => {
      live = false;
    };
  }, [history, attemptsRevision]);

  const games: readonly ObservedMove[] = useMemo(
    () => (snapshot.status === "ready" ? snapshot.moves : []),
    [snapshot],
  );
  const input: ProgressInput = useMemo(
    () => ({
      attempts: attempts ?? [],
      games,
      curriculum: stages,
      now: new Date(),
      timeZone,
    }),
    [attempts, games],
  );
  const progress = useMemo(() => deriveProgress(input), [input]);
  const pick = useMemo(
    () =>
      pickToday({
        moments: games.filter(({ outcome }) => outcome === "retry"),
        chancesTaken: chancesTried(games, attempts ?? []),
        attempts: attempts ?? [],
        puzzles: pack.puzzles,
        stars: progress.stars,
        now: input.now,
        alwaysServe: (moment) =>
          momentFromGame(moment, units)?.danger !== undefined,
      }),
    [games, attempts, progress, input],
  );
  const loading =
    attempts === undefined ||
    (view !== "review-home" && snapshot.status === "checking");
  // Puzzles for you, under Today's position: never today's own puzzle.
  const recommended = useMemo(
    () =>
      recommendedPuzzles({
        puzzles: pack.puzzles,
        attempts: attempts ?? [],
        stars: progress.stars,
        exclude:
          pick.kind === "similar"
            ? pick.puzzleId
            : pick.kind === "warm-up"
              ? warmUp?.id
              : undefined,
      }),
    [attempts, progress, pick],
  );

  const todayMoment = useMemo(
    () =>
      view === "today" && (pick.kind === "new" || pick.kind === "returning")
        ? momentFromGame(pick.moment, units)
        : undefined,
    [pick, view],
  );
  // Talking to Rook on Today: what the player wants to work on.
  const [talk, setTalk] = useState<{
    readonly line?: { readonly text: string; readonly understood?: string };
    readonly confirm?: {
      readonly goal: PracticeGoal;
      readonly label: string;
      readonly understood: string;
    };
  }>({});
  const [talking, setTalking] = useState(false);
  const practiceRequest = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      practiceRequest.current?.abort();
    },
    [view],
  );
  // Navigation questions belong to the surface where the player asks them.
  const [talkView, setTalkView] = useState(view);
  if (talkView !== view) {
    setTalkView(view);
    setTalk({});
  }

  // A checked position from the player's own games they have not practised.
  function findMoment(
    fits: (spec: MomentSpec) => boolean,
    outcome: ObservedMove["outcome"] = "retry",
  ) {
    const tried = new Set(
      (attempts ?? []).flatMap(({ source }) =>
        source.kind === "game"
          ? [`${source.gameId}:${String(source.ply)}`]
          : [],
      ),
    );
    for (const observed of games) {
      if (observed.outcome !== outcome || tried.has(gameMomentId(observed)))
        continue;
      const spec = momentFromGame(observed, units);
      if (spec && fits(spec)) return spec;
    }
    return undefined;
  }

  function navigateTab(tab: TabId) {
    if (tab === "play") onPlay();
    else if (tab === "games") onGames();
    else navigate(tab);
  }

  type PracticeAction =
    | { readonly kind: "open"; readonly position: MomentSpec }
    | { readonly kind: "navigate"; readonly run: () => void };

  function availablePracticeAction(
    goal: PracticeGoal,
  ): PracticeAction | undefined {
    const { action } = todayPracticePlaybook.actions[goal];
    switch (action.kind) {
      case "open-today": {
        const position = todayPosition();
        return position && { kind: "open", position };
      }
      case "open-game-position": {
        const position = findMoment((spec) =>
          action.exercise === "calculate"
            ? spec.calculate === true
            : spec.danger !== undefined,
        );
        return position && { kind: "open", position };
      }
      case "open-tactic": {
        const matches = (spec: MomentSpec) =>
          practisesTactic(spec, action.motif);
        const game = findMoment(matches) ?? findMoment(matches, "matched");
        if (game) return { kind: "open", position: game };
        const [puzzle] = recommendedPuzzles({
          puzzles: pack.puzzles.filter(
            ({ unitId, fen, solution }) =>
              unitId === action.unitId &&
              puzzleGoal(fen, solution).kind === "material" &&
              opensWithTactic(fen, solution[0], action.motif),
          ),
          attempts: attempts ?? [],
          stars: progress.stars,
          count: 1,
        });
        const position =
          puzzle && momentFromPuzzle(puzzle, units, PUZZLE_LABEL);
        return position && { kind: "open", position };
      }
      case "navigate":
        return {
          kind: "navigate",
          run: () => {
            const { destination } = action;
            if (destination === "profile") navigate("profile");
            else if (destination === "import") onImport();
            else navigateTab(destination);
          },
        };
    }
  }

  function sayUnavailable(goal: PracticeGoal, understood: string) {
    const action = todayPracticePlaybook.actions[goal];
    setTalk({
      line: {
        text:
          "unavailable" in action
            ? action.unavailable
            : "That action isn't available here.",
        understood,
      },
    });
  }

  function goTo(goal: PracticeGoal, understood: string) {
    const action = availablePracticeAction(goal);
    if (!action) {
      sayUnavailable(goal, understood);
      return;
    }
    switch (action.kind) {
      case "open":
        openMoment(action.position);
        break;
      case "navigate":
        action.run();
        break;
    }
  }

  async function talkToRook(text: string) {
    practiceRequest.current?.abort();
    const request = new AbortController();
    practiceRequest.current = request;
    setTalking(true);
    try {
      const outcome = await routePractice({
        text,
        online,
        routers: async () => {
          const { device, cloud } = await questionRouters();
          return { device, cloud: canUse("open-chat") ? cloud : undefined };
        },
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]),
      });
      if (request.signal.aborted) return;
      if (outcome.kind === "act") goTo(outcome.goal, outcome.understood);
      else if (outcome.kind === "confirm") {
        if (availablePracticeAction(outcome.goal)) {
          setTalk({
            line: {
              text: `Did you mean: ${outcome.label}?`,
              understood: outcome.understood,
            },
            confirm: outcome,
          });
        } else sayUnavailable(outcome.goal, outcome.understood);
      } else {
        setTalk({
          line: {
            text: "I couldn’t match that to a practice activity or screen I can open.",
          },
        });
      }
    } finally {
      if (practiceRequest.current === request) {
        practiceRequest.current = null;
        setTalking(false);
      }
    }
  }

  const talkControls: TodayTalk = {
    mode: online ? "online" : "offline",
    busy: talking,
    line: talk.line,
    confirm: talk.confirm
      ? {
          label: talk.confirm.label,
          onYes: () => {
            if (talk.confirm) goTo(talk.confirm.goal, talk.confirm.understood);
          },
          onNo: () => {
            setTalk({
              line: { text: "Tell me in other words, or tap what you'd like." },
            });
          },
        }
      : undefined,
    onAsk: (text) => {
      void talkToRook(text);
    },
    onClose: () => {
      practiceRequest.current?.abort();
    },
  };
  const navigationConversation = companion && (
    <TodayRookConversation talk={talkControls} />
  );

  const todayState: TodayState = loading
    ? { kind: "loading" }
    : pick.kind === "new" || pick.kind === "returning"
      ? {
          kind: "position",
          fen: pick.moment.drill.exercise.fen,
          sourceLabel: todayMoment?.sourceLabel ?? "Your game",
          prompt:
            todayMoment?.danger?.question ??
            todayMoment?.goal.prompt ??
            "Is there something here?",
          returning: pick.kind === "returning",
          origin: "game",
          calculate: todayMoment?.calculate === true,
        }
      : pick.kind === "similar"
        ? {
            kind: "position",
            fen: pack.puzzles.find(({ id }) => id === pick.puzzleId)?.fen ?? "",
            sourceLabel: PUZZLE_LABEL,
            prompt: puzzlePrompt(pick.puzzleId),
            returning: false,
            origin: "puzzle",
          }
        : pick.kind === "warm-up" && warmUp
          ? {
              kind: "warm-up",
              fen: warmUp.fen,
              prompt: puzzlePrompt(warmUp.id),
            }
          : { kind: "caught-up" };

  function open(target: ObservedMove | FollowUpPuzzle, label?: string) {
    const spec =
      "drill" in target
        ? todayMoment?.id === gameMomentId(target)
          ? todayMoment
          : momentFromGame(target, units)
        : momentFromPuzzle(target, units, label ?? PUZZLE_LABEL);
    if (spec) openMoment(spec);
  }

  function openMoment(spec: MomentSpec) {
    setMoment(spec);
    navigate("moment", momentPath(spec.id));
  }

  // A refresh or a pasted #moment/<id> link reopens the same position once
  // the player's games are read; an unknown id goes back to Today.
  const linked =
    view === "moment" && review === undefined ? linkedMoment() : undefined;
  const opened = moment?.id === linked ? moment : undefined;
  const linkedGame =
    linked !== undefined &&
    opened === undefined &&
    !linked.startsWith("puzzle:")
      ? games.find((entry) => gameMomentId(entry) === linked)
      : undefined;
  const restored = useMemo(() => {
    if (linked === undefined || opened !== undefined) return undefined;
    if (linked.startsWith("puzzle:")) {
      const puzzle = pack.puzzles.find(
        ({ id }) => id === linked.slice("puzzle:".length),
      );
      return puzzle
        ? momentFromPuzzle(
            puzzle,
            units,
            puzzle.id === warmUp?.id ? "Warm-up position" : PUZZLE_LABEL,
          )
        : undefined;
    }
    return linkedGame ? momentFromGame(linkedGame, units) : undefined;
  }, [linked, opened, linkedGame]);
  const unresolved =
    view === "moment" &&
    review === undefined &&
    opened === undefined &&
    restored === undefined &&
    (linked === undefined ||
      linked.startsWith("puzzle:") ||
      snapshot.status !== "checking");
  useEffect(() => {
    if (unresolved) navigate("today");
  }, [unresolved, navigate]);
  const reviewPosition = review?.position;
  const alternateSide = review?.alternateSide ?? false;
  const reviewMoment = useMemo(() => {
    if (reviewPosition === undefined) return undefined;
    const spec = momentFromGame(reviewPosition, units);
    if (!spec || !alternateSide) return spec;
    return {
      ...spec,
      sourceLabel:
        reviewPosition.game.playerColor === "black"
          ? "Reviewing Black’s moves"
          : "Reviewing White’s moves",
    };
  }, [reviewPosition, alternateSide]);
  const active = reviewMoment ?? opened ?? restored;
  // A moment from a game's opening offers that game's opening storyboard.
  const source = active?.source;
  const openingGame =
    source?.kind === "game" && source.ply <= OPENING_PLIES
      ? (reviewPosition?.game ??
        (snapshot.status === "ready"
          ? snapshot.games.find(({ id }) => id === source.gameId)
          : undefined))
      : undefined;
  const opening = useOpeningReview(openingGame);
  const dangers = active?.danger?.facts;

  function todayPosition(): MomentSpec | undefined {
    if (pick.kind === "new" || pick.kind === "returning")
      return todayMoment ?? momentFromGame(pick.moment, units);
    if (pick.kind === "similar") {
      const puzzle = pack.puzzles.find(({ id }) => id === pick.puzzleId);
      return puzzle && momentFromPuzzle(puzzle, units, PUZZLE_LABEL);
    }
    if (pick.kind === "warm-up" && warmUp)
      return momentFromPuzzle(warmUp, units, "Warm-up position");
    return undefined;
  }

  function playToday() {
    const position = todayPosition();
    if (position) openMoment(position);
  }

  function lookAt(source: MomentAttemptRecord["source"]) {
    if (source.kind === "game") {
      const observed = games.find(
        (entry) =>
          gameMomentId(entry) === `${source.gameId}:${String(source.ply)}`,
      );
      if (observed) open(observed);
      return;
    }
    const puzzle = pack.puzzles.find(({ id }) => id === source.puzzleId);
    if (puzzle) open(puzzle);
  }

  const rating = ratings.at(-1)?.after ?? INITIAL_PLAYER_ELO;
  const monthStart = new Date(input.now.getFullYear(), input.now.getMonth(), 1);
  const thisMonth = ratings.filter(
    ({ completedAt }) => new Date(completedAt) >= monthStart,
  );
  const ratingDelta =
    thisMonth.length === 0 ? 0 : rating - (thisMonth[0]?.before ?? rating);
  const rank = rankForElo(rating);
  const next = ranks.find(({ floor }) => floor > rating);

  const tabs = (current: TabId | undefined) =>
    ({
      kind: "tabs",
      current,
      todayWaiting: pick.kind === "new" || pick.kind === "returning",
      onNavigate: navigateTab,
      start: (
        <>
          {!loading && <StreakChip days={progress.streak.current} />}
          {!loading && <XpChip xp={progress.xp} />}
        </>
      ),
      end: (
        <Avatar
          name={playerName}
          badgeUrl={rankArt[rank.name]}
          onClick={() => {
            navigate("profile");
          }}
        />
      ),
    }) as const;

  if (view === "moment") {
    const fromSky = parentPage() === "#sky";
    return (
      <AppShell
        mode={{
          kind: "focus",
          exitLabel:
            review?.exitLabel ??
            (fromSky ? "Back to Sky" : "Leave this position"),
          onExit:
            review?.onExit ??
            (() => {
              if (fromSky)
                returnToParent(() => {
                  navigate("sky");
                });
              else navigate("today");
            }),
          top: (
            <>
              {review ? (
                <>
                  {review.onReplay && (
                    <Pill onClick={review.onReplay}>Full replay</Pill>
                  )}
                  {review.onReport && (
                    <Pill onClick={review.onReport}>Full report</Pill>
                  )}
                </>
              ) : (
                <ProgressDots
                  total={progress.dailyGoal.target}
                  done={Math.min(
                    progress.dailyGoal.done,
                    progress.dailyGoal.target,
                  )}
                />
              )}
              <NetworkPill online={online} />
            </>
          ),
        }}
      >
        {active === undefined ? (
          <PositionLoading>Opening your position…</PositionLoading>
        ) : (
          <MomentScreen
            key={active.id}
            moment={active}
            online={online}
            openingFrames={
              opening.kind === "ready" ? opening.review.frames : undefined
            }
            checkMove={(uci, signal) =>
              checkTry({ position: active, uci, engine, signal })
            }
            checkFrom={(position, uci, signal) =>
              checkTry({ position, uci, engine, signal })
            }
            analyzePosition={analyzePosition}
            explainWhy={explainWhyOnline}
            answerOpen={canUse("open-chat") ? answerOpenOnline : undefined}
            models={{
              nano: nanoReady,
              flash: online && canUse("open-chat") ? "ready" : "offline",
            }}
            askFlash={async (question, signal) => {
              const { cloud } = await questionRouters();
              return routeQuestion({
                ...question,
                learnerPlayed: active.playedInGame?.san,
                online,
                cloud,
                device: undefined,
                signal,
              });
            }}
            assessPosition={readBar}
            readDanger={
              dangers && (nanoReady || (online && canUse("open-chat")))
                ? async (text, signal, coaching) => {
                    const { device, cloud } = await questionRouters();
                    const context = {
                      text,
                      facts: dangers,
                      coaching,
                      signal: AbortSignal.any([
                        signal,
                        AbortSignal.timeout(18_000),
                      ]),
                    };
                    const local = await readDanger({
                      ...context,
                      router: nanoReady ? device : undefined,
                    });
                    if (
                      !online ||
                      !canUse("open-chat") ||
                      context.signal.aborted ||
                      (local.kind === "read" && local.factId !== undefined) ||
                      local.kind === "request-hint" ||
                      local.kind === "request-explanation"
                    )
                      return local;
                    const onlineReading = await readDanger({
                      ...context,
                      router: cloud,
                    });
                    return onlineReading.kind === "unrouted"
                      ? local
                      : onlineReading;
                  }
                : undefined
            }
            pickHint={
              dangers && nanoReady
                ? async (text, signal) =>
                    pickHint({
                      text,
                      fen: active.fen,
                      router: (await questionRouters()).device,
                      signal,
                    })
                : undefined
            }
            // Offline with no on-device model, a request only waits.
            splitLine={online || nanoReady ? lineSplitter : undefined}
            routeVoice={async (context, signal) => {
              const cancelled = () => signal.aborted;
              const { device, cloud } = await questionRouters();
              if (cancelled()) return undefined;
              const choice = await device?.routeVoice?.(context, signal);
              if (choice !== undefined || cancelled()) return choice;
              if (online && canUse("open-chat"))
                return cloud?.routeVoice?.(context, signal);
              return undefined;
            }}
            askRook={async (question, signal) => {
              const available = await questionRouters();
              return routeNanoFirst({
                ...question,
                learnerPlayed: active.playedInGame?.san,
                online,
                cloud: canUse("open-chat") ? available.cloud : undefined,
                device: available.device,
                signal,
              });
            }}
            onComplete={async (result) => {
              const record = momentRecord({
                id: `${active.id}@${new Date().toISOString()}`,
                result,
                source: active.source,
                unitId: active.unitId,
                completedAt: new Date(),
              });
              if (!record) return;
              const saved = await history.moments.add(record);
              if (!saved.ok) throw new Error(saved.error.message);
              const updated = [...(attemptCache.get(history) ?? []), record];
              attemptCache.set(history, updated);
              setAttempts(updated);
              setAttemptsRevision((revision) => revision + 1);
            }}
            onContinue={() => {
              // A moment from a game's replay goes back to the game.
              if (review) review.onExit();
              else navigate("recap");
            }}
            trackProgress={!alternateSide}
            dailyGoal={alternateSide ? undefined : progress.dailyGoal}
            readsAloud={voice}
          />
        )}
      </AppShell>
    );
  }

  if (loading && (view === "sky" || view === "profile" || view === "recap")) {
    const mode =
      view === "recap"
        ? {
            kind: "focus" as const,
            exitLabel: "Back to today",
            onExit: () => {
              navigate("today");
            },
          }
        : tabs(view === "sky" ? "sky" : undefined);
    return (
      <AppShell mode={mode}>
        <LoadingState shape={view === "sky" ? "sky" : "page"}>
          {view === "sky"
            ? "Opening your sky…"
            : view === "profile"
              ? "Opening your profile…"
              : "Preparing your recap…"}
        </LoadingState>
      </AppShell>
    );
  }

  if (view === "recap") {
    const recap = dayRecap(input);
    const fresh = recap.newIdeas[0];
    return (
      <AppShell
        mode={{
          kind: "focus",
          exitLabel: "Back to today",
          onExit: () => {
            navigate("today");
          },
        }}
      >
        <RecapScreen
          recap={recap}
          ideas={progress.ideas}
          unitTitles={unitTitles}
          totalUnits={unitTitles.size}
          rookLine={recapRookLine(
            fresh ? (unitTitles.get(fresh) ?? "a new idea") : undefined,
          )}
          onPlayGame={onPlay}
          onNextMoment={() => {
            navigate("today");
          }}
          onSeeSky={() => {
            navigate("sky");
          }}
        />
        {navigationConversation}
      </AppShell>
    );
  }

  if (view === "sky") {
    const gameReview = summarizeSkyGames(input);
    const seen = new Set(
      input.attempts.flatMap(({ source }) =>
        source.kind === "puzzle" ? [source.puzzleId] : [],
      ),
    );
    const followUp = pack.puzzles.find(
      ({ id, unitId }) => unitId === gameReview.focus?.unitId && !seen.has(id),
    );
    return (
      <AppShell mode={tabs("sky")}>
        <SkyScreen
          stages={skyStages}
          stars={progress.stars}
          newestStar={progress.newestStar}
          soundHistoryKey={
            loading ? undefined : history.key("chesscue-heard-sky-milestones")
          }
          history={(unitId) => unitHistory(input, unitId)}
          onLook={lookAt}
          gameReview={gameReview}
          followUp={
            followUp ? { kind: "puzzle", puzzleId: followUp.id } : undefined
          }
        />
        {navigationConversation}
      </AppShell>
    );
  }

  if (view === "review-home")
    return (
      <AppShell mode={tabs("games")}>
        {reviewHome}
        {navigationConversation}
      </AppShell>
    );

  if (view === "profile")
    return (
      <AppShell mode={tabs(undefined)}>
        <ProfileScreen
          name={playerName}
          rank={{ name: rank.name, badgeUrl: rankArt[rank.name] }}
          rating={rating}
          ratingDelta={ratingDelta}
          nextRank={
            next ? { name: next.name, ratingNeeded: next.floor } : undefined
          }
          progress={progress}
          unitTitles={unitTitles}
          stageTitles={stageTitles}
          voice={{ enabled: voice, available: "speechSynthesis" in window }}
          onVoiceChange={(enabled) => {
            setVoice(enabled);
            try {
              localStorage.setItem(VOICE_KEY, enabled ? "1" : "0");
            } catch {
              // The setting lasts for this visit.
            }
          }}
          savedUsernames={readImportUsernames(
            history.key(IMPORT_USERNAMES_KEY),
          )}
          syncState={signedIn ? "synced" : "signed-out"}
          onOpenAccount={onOpenAccount}
          onOpenSky={() => {
            navigate("sky");
          }}
          onImportFrom={(site) => {
            onImportFrom(site === "Lichess" ? "lichess" : "chesscom");
          }}
          thinking={{ online, nano: nanoStatus, cloud: cloudConfigured }}
        />
        {navigationConversation}
      </AppShell>
    );

  return (
    <AppShell mode={tabs("today")}>
      <TodayScreen
        state={todayState}
        goal={progress.dailyGoal}
        week={progress.week}
        onPlay={playToday}
        onImport={onImport}
        onPlayGame={onPlay}
        onSky={() => {
          navigate("sky");
        }}
        puzzles={loading ? [] : recommended}
        onOpenPuzzle={(id) => {
          const puzzle = pack.puzzles.find((entry) => entry.id === id);
          if (puzzle) open(puzzle);
        }}
        talk={talkControls}
      />
    </AppShell>
  );
}
