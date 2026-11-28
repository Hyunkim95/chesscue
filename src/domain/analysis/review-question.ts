import { Chess, SQUARES, type Color, type Move, type Square } from "chess.js";

import { movesInWords } from "../game/exploration-intent";
import { voiceNotation } from "../game/voice-notation";
import {
  capturedSquare,
  fileOf,
  joinedAnd,
  kingAlignment,
  PIECE_NAME,
  PIECE_VALUE,
  piecesOf,
  rankOf,
  squareAt,
} from "./board-relations";
import type { BoardArrow } from "./board-move-cues";
import {
  definitionConcept,
  REVIEW_CONCEPTS,
  type ReviewConcept,
  type ReviewConceptView,
} from "./review-concepts";
import { checkCaptureClaim } from "./review-capture-claim";

export const sideName = (color: "w" | "b") =>
  color === "w" ? "White" : "Black";

export interface ReviewQuestionState {
  readonly fen: string;
  readonly move?: Move | undefined;
  readonly previewMoves?: readonly Move[] | undefined;
  readonly concept?: ReviewConcept | undefined;
  readonly selected?: Square | undefined;
  readonly knight?: Square | undefined;
  readonly awaitingKnight?: "pin" | "leave" | undefined;
  readonly beforePawn?: ReviewQuestionState | undefined;
  readonly answer?: string | undefined;
  readonly evidence?:
    | {
        readonly squares: readonly Square[];
        readonly arrows: readonly BoardArrow[];
      }
    | undefined;
  readonly showEvidence?: boolean | undefined;
}

export interface ReviewQuestionContext {
  readonly text: string;
  readonly source: "typed" | "spoken";
  readonly fen: string;
  readonly sideToMove: "White" | "Black";
  readonly branch: "replay" | "preview";
  readonly replayPly: number;
  readonly lastMoveSan: string | undefined;
  readonly shownMoves?:
    | readonly { readonly uci: string; readonly san: string }[]
    | undefined;
  readonly comparisonMoves?:
    | readonly { readonly uci: string; readonly san: string }[]
    | undefined;
  readonly selectedSquare: Square | undefined;
  readonly previousTurn:
    | { readonly text: string; readonly answer: string }
    | undefined;
  readonly referencedKnight: Square | undefined;
  readonly referencedConcept?: ReviewConcept | undefined;
  readonly comparisonSteps?:
    | readonly {
        readonly branch: "played" | "alternative";
        readonly step: number;
        readonly san: string;
        readonly caption: string;
      }[]
    | undefined;
}

export type ReviewBoardCheck =
  | {
      readonly action: "inspect-pin";
      readonly knight: Square;
      readonly blocker?: Square | undefined;
    }
  | { readonly action: "clarify-knight" }
  | { readonly action: "clarify-capture" }
  | { readonly action: "explain-move" }
  | {
      readonly action: "describe-concept";
      readonly concept: ReviewConcept;
      readonly view: ReviewConceptView;
    }
  | {
      readonly action: "inspect-capture";
      readonly target: Square;
      readonly from?: Square | undefined;
    };

export type ReviewQuestionAction =
  | ReviewBoardCheck
  | {
      readonly action: "compare-move";
      readonly alternativeUci?: string | undefined;
    }
  | {
      readonly action: "compare-position";
      readonly firstUci: string;
      readonly secondUci?: string | undefined;
    }
  | {
      readonly action: "show-comparison-step";
      readonly branch: "played" | "alternative";
      readonly step: number;
    }
  | { readonly action: "inspect-repetition" };

export type InterpretReviewQuestion = (
  context: ReviewQuestionContext,
  signal: AbortSignal,
) => Promise<ReviewQuestionAction | undefined>;

export const REVIEW_QUESTION_FALLBACK =
  "Ask about a pin or capture, compare moves, or ask what an outpost is.";

function answer(state: ReviewQuestionState, copy: string): ReviewQuestionState {
  return {
    ...state,
    answer: copy,
    concept: undefined,
    awaitingKnight: undefined,
    evidence: undefined,
    showEvidence: false,
  };
}

export interface RecordedReviewMove {
  readonly fenBefore: string;
  readonly uci: string;
}

export function checkReviewQuestion(
  state: ReviewQuestionState,
  request: ReviewBoardCheck,
  recordedMove?: RecordedReviewMove,
): ReviewQuestionState | undefined {
  if (request.action === "explain-move")
    return explainReviewMove(state, recordedMove);
  if (request.action === "clarify-capture")
    return answer(
      state,
      "Which piece would you like to take? Select it or name its square.",
    );
  if (request.action === "describe-concept") {
    return {
      ...answer(state, REVIEW_CONCEPTS[request.concept][request.view]),
      concept: request.concept,
    };
  }
  if (request.action === "inspect-capture") {
    const { text, squares, arrows } = checkCaptureClaim(
      new Chess(state.fen),
      request.target,
      request.from,
    );
    return {
      ...answer(state, text),
      evidence: { squares, arrows },
      showEvidence: true,
    };
  }
  if (request.action === "clarify-knight")
    return {
      ...answer(state, "Which knight? Select it or say its square."),
      awaitingKnight: "pin",
    };

  const board = new Chess(state.fen);
  if (board.get(request.knight)?.type !== "n") return undefined;

  const checked = checkKnightPin(
    state,
    board,
    request.knight,
    false,
    request.blocker,
  );
  return {
    ...checked,
    showEvidence: checked.evidence !== undefined,
    selected: undefined,
  };
}

export function reviewMove(
  state: ReviewQuestionState,
  recorded?: RecordedReviewMove,
): Move | undefined {
  const move =
    state.move ??
    (recorded &&
      new Chess(recorded.fenBefore)
        .moves({ verbose: true })
        .find(({ lan }) => lan === recorded.uci));
  return move?.after === state.fen ? move : undefined;
}

function explainReviewMove(
  state: ReviewQuestionState,
  recorded?: RecordedReviewMove,
): ReviewQuestionState | undefined {
  const move = reviewMove(state, recorded);
  if (!move) return undefined;

  const board = new Chess(state.fen);
  const moveCue = { from: move.from, to: move.to, kind: "move" as const };
  const result = (
    copy: string,
    squares: readonly Square[] = [move.to],
    attack?: Square,
  ) => ({
    ...answer(state, copy),
    evidence: {
      squares,
      arrows: attack
        ? [moveCue, { from: move.to, to: attack, kind: "attack" as const }]
        : [moveCue],
    },
    showEvidence: true,
  });

  if (board.isCheckmate()) return result(`${move.san} is checkmate.`);
  if (board.isStalemate())
    return result(
      `${move.san} leaves ${sideName(board.turn())} with no legal move and no check, so the game is drawn.`,
    );

  if (move.piece === "r" && !move.from.startsWith(move.to.charAt(0))) {
    const file = move.to.charAt(0);
    const squares = SQUARES.filter((square) => square.startsWith(file));
    const pawns = squares.filter((square) => board.get(square)?.type === "p");
    if (pawns.length === 0) {
      const farEnd = squareAt(fileOf(move.to), rankOf(move.to) < 4 ? 7 : 0);
      const clear =
        farEnd && board.attackers(farEnd, move.color).includes(move.to)
          ? farEnd
          : undefined;
      return result(
        `${move.san} puts the rook on the open ${file}-file. Neither side has a pawn there${clear ? `, and the rook has a clear line to ${clear}` : ""}.`,
        squares,
        clear,
      );
    }
    if (pawns.every((square) => board.get(square)?.color !== move.color)) {
      const attackedPawn = pawns.find((square) =>
        board.attackers(square, move.color).includes(move.to),
      );
      return result(
        `${move.san} puts the rook on a half-open ${file}-file. ${sideName(board.turn())} still has ${pawns.length === 1 ? "a pawn" : "pawns"} on ${joinedAnd(pawns)}${attackedPawn ? `, and the rook attacks ${attackedPawn}` : ""}.`,
        squares,
        attackedPawn,
      );
    }
  }

  if (move.captured) {
    const capture = capturedSquare(move);
    return result(
      `${move.san} captures the ${PIECE_NAME[move.captured]} on ${capture}${board.isCheck() ? " and gives check" : ""}.`,
      capture !== move.to ? [capture, move.to] : [move.to],
    );
  }
  if (board.isCheck()) return result(`${move.san} puts the king in check.`);

  const before = new Chess(move.before);
  const uncoveredTargets = piecesOf(board, board.turn()).filter(
    (piece) =>
      board.attackers(piece.square, move.color).includes(move.to) &&
      !before.attackers(piece.square, move.color).includes(move.from),
  );
  const [target] = uncoveredTargets.toSorted(
    (a, b) => PIECE_VALUE[b.type] - PIECE_VALUE[a.type],
  );
  if (target)
    return result(
      `${move.san} attacks the ${PIECE_NAME[target.type]} on ${target.square} from ${move.to}.`,
      [move.to, target.square],
      target.square,
    );

  return result(
    `${move.san} moves the ${PIECE_NAME[move.piece]} to ${move.to}. Comparing it with another move would show what each move achieves.`,
  );
}

function alignmentEvidence(
  alignment: NonNullable<ReturnType<typeof kingAlignment>>,
) {
  const { source, target, king, blockers } = alignment;
  return {
    squares: [source, target, ...blockers, king],
    arrows: [
      {
        from: source,
        to: blockers.length ? target : king,
        kind: "attack" as const,
      },
    ],
  };
}

export function reviewVariation(
  state: ReviewQuestionState,
  move: Move,
): ReviewQuestionState {
  const knight = move.from === state.knight ? move.to : state.knight;
  const after = new Chess(move.after);
  const outcome = after.isCheckmate()
    ? "Checkmate."
    : after.isStalemate()
      ? "Stalemate."
      : `${sideName(after.turn())} to move.`;
  return {
    ...state,
    fen: move.after,
    move,
    concept: undefined,
    previewMoves: [
      ...(state.fen === move.before ? (state.previewMoves ?? []) : []),
      move,
    ],
    beforePawn:
      move.piece === "p"
        ? { ...state, beforePawn: undefined }
        : state.beforePawn,
    selected: undefined,
    awaitingKnight: undefined,
    knight:
      knight === move.to && move.from !== state.knight ? undefined : knight,
    answer: `${sideName(move.color)} plays ${move.san}. ${outcome}`,
    evidence: {
      squares: [move.from, move.to],
      arrows: [{ from: move.from, to: move.to, kind: "preview" }],
    },
    showEvidence: true,
  };
}

export function answerReviewQuestion(
  state: ReviewQuestionState,
  rootFen: string,
  input: string,
): ReviewQuestionState | undefined {
  const text = voiceNotation(input)
    .trim()
    .replace(/[’']/g, "")
    .replace(/[?!.]+$/, "");
  const board = new Chess(state.fen);
  const reply = (copy: string) => answer(state, copy);

  if (/^(?:go |take me )?back to before (?:the |that )?pawn mov/.test(text)) {
    return {
      ...(state.beforePawn ?? { fen: rootFen }),
      selected: undefined,
      beforePawn: undefined,
      awaitingKnight: undefined,
      evidence: undefined,
      showEvidence: false,
      answer: state.beforePawn
        ? "Back before the pawn move."
        : "Back to the replay position.",
    };
  }
  if (
    /^(?:show (?:me )?why|show me|why|show (?:it )?on the board)$/.test(text) &&
    state.evidence
  )
    return { ...state, showEvidence: true };

  const concept = definitionConcept(text);
  if (concept)
    return checkReviewQuestion(state, {
      action: "describe-concept",
      concept,
      view: "definition",
    });

  if (
    /^(?:what if|try|play)\b/.test(text) ||
    /^[a-h][1-8]=[qrbn]$/.test(text)
  ) {
    const target = SQUARES.find((candidate) => text.endsWith(candidate));
    const alignment = state.knight && kingAlignment(board, state.knight);
    const blocker = alignment?.blockers.find(
      (square) => board.get(square)?.type === "p",
    );
    const refersToPawn = /\b(?:that|this) pawn\b/.test(text);
    if (refersToPawn && !blocker)
      return reply(
        "Which pawn? Name its starting square and where it should go.",
      );
    const legal = movesInWords(text, state.fen);
    const moves = refersToPawn
      ? legal.filter(({ from, to }) => from === blocker && to === target)
      : legal;
    const [move] = moves;
    if (!move)
      return reply(
        "I couldn’t find that legal move here. Name its starting square and destination.",
      );
    if (moves.length > 1)
      return reply(
        `Which move? ${joinedAnd(moves.map(({ san }) => san))} are legal.`,
      );
    const next = reviewVariation(state, move);
    if (!refersToPawn || !alignment || !blocker) return next;
    const pin = kingAlignment(new Chess(next.fen), alignment.target);
    if (!pin || pin.blockers.length > 0) return next;
    return {
      ...next,
      answer: `After ${move.san}, ${blocker} is empty and the knight on ${pin.target} shields the king on ${pin.king}.`,
      evidence: { ...alignmentEvidence(pin), squares: [blocker] },
    };
  }

  const named = SQUARES.find((square) => text.split(/\s+/).includes(square));
  const choosingKnight =
    state.awaitingKnight !== undefined && named !== undefined;
  const asksToLeave =
    (choosingKnight && state.awaitingKnight === "leave") ||
    /\b(?:jump|move|leave|escape)\b.*(?:away|now|leave)/.test(text);
  if (!/\bpin(?:ned)?\b/.test(text) && !asksToLeave && !choosingKnight)
    return undefined;

  const color: Color | undefined = /\bblack\b/.test(text)
    ? "b"
    : /\bwhite\b/.test(text)
      ? "w"
      : undefined;
  const reference = named ?? state.selected ?? state.knight;
  const knights = (
    color
      ? [color]
      : ([board.turn(), board.turn() === "w" ? "b" : "w"] as const)
  ).flatMap((owner) => board.findPiece({ type: "n", color: owner }).sort());
  const candidates = reference
    ? knights.filter((square) => square === reference)
    : knights;
  const [knight] = candidates;
  if (!knight || candidates.length > 1)
    return {
      ...reply(
        candidates.length > 1
          ? `Which knight? Select one or say its square: ${joinedAnd(candidates)}.`
          : "Which knight? Select it or say its square.",
      ),
      awaitingKnight: asksToLeave ? "leave" : "pin",
    };

  return checkKnightPin(state, board, knight, asksToLeave);
}

function checkKnightPin(
  state: ReviewQuestionState,
  board: Chess,
  knight: Square,
  asksToLeave: boolean,
  claimedBlocker?: Square,
): ReviewQuestionState {
  const piece = board.get(knight);
  if (!piece)
    return answer(state, "Which knight? Select it or say its square.");
  const alignment = kingAlignment(board, knight);
  const escapes = board.moves({ square: knight, verbose: true });
  const namedKnight = `${sideName(piece.color)}’s knight on ${knight}`;
  // A layout can establish the pin even if it's currently the other side's
  // turn. To demonstrate with legal moves, find a reply that leaves it intact.
  if (
    asksToLeave &&
    alignment?.blockers.length === 0 &&
    board.turn() !== piece.color
  ) {
    const replies = board.moves({ verbose: true });
    const keepsPin = (move: Move) =>
      kingAlignment(new Chess(move.after), knight)?.blockers.length === 0 &&
      new Chess(move.after).moves({ square: knight }).length === 0;
    const proof =
      replies.find((move) => move.isKingsideCastle() && keepsPin(move)) ??
      replies.find(keepsPin);
    if (proof) {
      const next = reviewVariation({ ...state, knight }, proof);
      const pin = kingAlignment(new Chess(next.fen), knight);
      if (pin)
        return {
          ...next,
          answer: `It was ${sideName(proof.color)} to move. After ${proof.san}, ${sideName(piece.color)} has no legal move from ${knight}.`,
          evidence: alignmentEvidence(pin),
        };
    }
  }

  const pinned = alignment?.blockers.length === 0;
  if (!alignment)
    return {
      ...answer(state, `${namedKnight} has no pin to its king.`),
      knight,
    };
  const source = board.get(alignment.source);
  const blocks = alignment.blockers.map((square) => {
    const blocker = board.get(square);
    return blocker ? `the ${PIECE_NAME[blocker.type]} on ${square}` : square;
  });
  // Choose a verified example that stays closest to the knight's own king.
  const distance = (a: Square, b: Square) =>
    Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) +
    Math.abs(Number(a[1]) - Number(b[1]));
  const escape = escapes.toSorted(
    (a, b) => distance(a.to, alignment.king) - distance(b.to, alignment.king),
  )[0];
  const detail = pinned
    ? `${namedKnight} shields the king on ${alignment.king} from the ${source ? PIECE_NAME[source.type] : "attacker"} on ${alignment.source}.`
    : `The ${source ? PIECE_NAME[source.type] : "attacker"} on ${alignment.source} attacks ${namedKnight}, but ${joinedAnd(blocks)} ${blocks.length === 1 ? "blocks" : "block"} the line to ${alignment.king}.`;
  const correction =
    claimedBlocker && !alignment.blockers.includes(claimedBlocker)
      ? `${claimedBlocker} does not block this line. `
      : "";
  return {
    ...answer(
      state,
      correction + detail + (escape ? ` ${escape.san} is legal.` : ""),
    ),
    knight,
    evidence: alignmentEvidence(alignment),
  };
}
