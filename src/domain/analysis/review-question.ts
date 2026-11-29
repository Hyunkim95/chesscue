import { Chess, SQUARES, type Color, type Move, type Square } from "chess.js";

import { movesInWords } from "../game/exploration-intent";
import { voiceNotation } from "../game/voice-notation";
import {
  capturedSquare,
  fileOf,
  joinedAnd,
  kingAlignment,
  opponent,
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

export const PIN_SUBJECT_TYPES = ["p", "n", "b", "r", "q"] as const;
export const COMPARISON_BRANCHES = ["played", "alternative"] as const;

type PinSubjectType = (typeof PIN_SUBJECT_TYPES)[number];
export type ComparisonBranch = (typeof COMPARISON_BRANCHES)[number];

export interface ReviewQuestionState {
  readonly fen: string;
  readonly move?: Move | undefined;
  readonly previewMoves?: readonly Move[] | undefined;
  readonly concept?: ReviewConcept | undefined;
  readonly selected?: Square | undefined;
  readonly pinSubject?: Square | undefined;
  readonly awaitingPin?:
    | {
        readonly kind: "pin" | "leave";
        readonly piece?: PinSubjectType | undefined;
      }
    | undefined;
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
  readonly playerSide?: "White" | "Black" | undefined;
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
  readonly referencedPinSubject: Square | undefined;
  readonly referencedConcept?: ReviewConcept | undefined;
  readonly comparisonSteps?:
    | readonly {
        readonly branch: ComparisonBranch;
        readonly step: number;
        readonly san: string;
        readonly caption: string;
      }[]
    | undefined;
}

export type ReviewBoardCheck =
  | {
      readonly action: "inspect-pin";
      readonly target: Square;
      readonly piece?: PinSubjectType | undefined;
      readonly blocker?: Square | undefined;
      readonly destination?: Square | undefined;
    }
  | {
      readonly action: "clarify-pin";
      readonly piece?: PinSubjectType | undefined;
    }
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
      readonly preferredLine?: ComparisonBranch | undefined;
    }
  | {
      readonly action: "compare-position";
      readonly firstUci: string;
      readonly secondUci?: string | undefined;
      readonly preferredLine?: ComparisonBranch | undefined;
    }
  | {
      readonly action: "show-comparison-step";
      readonly branch: ComparisonBranch;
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
    awaitingPin: undefined,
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
  if (request.action === "clarify-pin") {
    const name = request.piece ? PIECE_NAME[request.piece] : "piece";
    return {
      ...answer(state, `Which ${name}? Select it or say its square.`),
      awaitingPin: { kind: "pin", piece: request.piece },
    };
  }

  const board = new Chess(state.fen);
  const piece = board.get(request.target);
  if (
    !piece ||
    piece.type === "k" ||
    (request.piece !== undefined && piece.type !== request.piece)
  )
    return undefined;

  const checked = checkPin(state, board, request.target, {
    blocker: request.blocker,
    destination: request.destination,
  });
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

  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    const longCastle = move.isQueensideCastle();
    const rookFrom = squareAt(longCastle ? 0 : 7, rankOf(move.from));
    const rookTo = squareAt(longCastle ? 3 : 5, rankOf(move.to));
    if (rookFrom && rookTo) {
      return {
        ...answer(
          state,
          `${move.san} moves the king to ${move.to} and brings the rook from ${rookFrom} to ${rookTo}.`,
        ),
        evidence: {
          squares: [move.to, rookTo],
          arrows: [
            { ...moveCue, offset: 0.12 },
            { from: rookFrom, to: rookTo, kind: "move", offset: 0.12 },
          ],
        },
        showEvidence: true,
      };
    }
  }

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
  const pinSubject =
    move.from === state.pinSubject
      ? move.to
      : move.captured && capturedSquare(move) === state.pinSubject
        ? undefined
        : state.pinSubject;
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
    awaitingPin: undefined,
    pinSubject,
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
  viewer?: Color,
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
      awaitingPin: undefined,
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
    const alignment =
      state.pinSubject && kingAlignment(board, state.pinSubject);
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
    const piece = board.get(alignment.target);
    if (!pin || pin.blockers.length > 0 || !piece) return next;
    return {
      ...next,
      answer: `After ${move.san}, ${blocker} is empty and the ${PIECE_NAME[piece.type]} on ${pin.target} shields the king on ${pin.king}.`,
      evidence: { ...alignmentEvidence(pin), squares: [blocker] },
    };
  }

  const named = SQUARES.filter((square) => text.split(/\s+/).includes(square));
  const choosingPin = state.awaitingPin !== undefined && named.length === 1;
  const asksToLeave =
    (choosingPin && state.awaitingPin.kind === "leave") ||
    /\b(?:jump|move|leave|escape)\b.*(?:away|now|leave)/.test(text);
  if (!/\bpin(?:ned)?\b/.test(text) && !asksToLeave && !choosingPin)
    return undefined;
  if (named.length > 1) return undefined;

  const pieceNames = [
    ...text.matchAll(/\b(pawn|knight|bishop|rook|queen)s?\b/g),
  ];
  if (pieceNames.length > 1) return undefined;
  const white = /\bwhite\b/.test(text);
  const black = /\bblack\b/.test(text);
  if (white && black) return undefined;
  const mine = /\bmy (?:pawn|knight|bishop|rook|queen)/.test(text);
  const color = white ? "w" : black ? "b" : mine ? viewer : undefined;
  const pieceName = pieceNames[0]?.[1];
  const pieceType =
    PIN_SUBJECT_TYPES.find((type) => PIECE_NAME[type] === pieceName) ??
    (choosingPin ? state.awaitingPin.piece : undefined);
  const reference = named[0] ?? state.selected ?? state.pinSubject;
  const candidates = (
    color ? [color] : ([board.turn(), opponent(board.turn())] as const)
  ).flatMap((owner) =>
    pieceType
      ? board.findPiece({ type: pieceType, color: owner }).sort()
      : piecesOf(board, owner)
          .filter(({ type }) => type !== "k")
          .map(({ square }) => square)
          .sort(),
  );
  const target =
    reference && candidates.includes(reference)
      ? reference
      : !reference && candidates.length === 1
        ? candidates[0]
        : undefined;
  if (!target) {
    const name = pieceType ? PIECE_NAME[pieceType] : "piece";
    return {
      ...reply(
        !reference && candidates.length > 1 && candidates.length <= 6
          ? `Which ${name}? Select one or say its square: ${joinedAnd(candidates)}.`
          : `Which ${name}? Select it or say its square.`,
      ),
      awaitingPin: { kind: asksToLeave ? "leave" : "pin", piece: pieceType },
    };
  }

  return checkPin(state, board, target, { asksToLeave });
}

function checkPin(
  state: ReviewQuestionState,
  board: Chess,
  target: Square,
  options: {
    readonly asksToLeave?: boolean;
    readonly blocker?: Square | undefined;
    readonly destination?: Square | undefined;
  },
): ReviewQuestionState {
  const piece = board.get(target);
  if (!piece) return answer(state, "Which piece? Select it or say its square.");
  const alignment = kingAlignment(board, target);
  const legal = board.moves({ square: target, verbose: true });
  const namedPiece = `${sideName(piece.color)}’s ${PIECE_NAME[piece.type]} on ${target}`;
  // Demonstrate an out-of-turn knight pin by first playing a legal move
  // that leaves the pin intact.
  if (
    options.asksToLeave &&
    piece.type === "n" &&
    alignment?.blockers.length === 0 &&
    board.turn() !== piece.color
  ) {
    const replies = board.moves({ verbose: true });
    const keepsPin = (move: Move) => {
      const after = new Chess(move.after);
      return (
        kingAlignment(after, target)?.blockers.length === 0 &&
        after.moves({ square: target }).length === 0
      );
    };
    const proof =
      replies.find((move) => move.isKingsideCastle() && keepsPin(move)) ??
      replies.find(keepsPin);
    if (proof) {
      const next = reviewVariation({ ...state, pinSubject: target }, proof);
      const pin = kingAlignment(new Chess(next.fen), target);
      if (pin)
        return {
          ...next,
          answer: `It was ${sideName(proof.color)} to move. After ${proof.san}, ${sideName(piece.color)} has no legal move from ${target}.`,
          evidence: alignmentEvidence(pin),
        };
    }
  }

  const pinned = alignment?.blockers.length === 0;
  const source = alignment && board.get(alignment.source);
  const attacker = source ? PIECE_NAME[source.type] : "attacker";
  const blocks =
    alignment?.blockers.map((square) => {
      const blocker = board.get(square);
      return blocker ? `the ${PIECE_NAME[blocker.type]} on ${square}` : square;
    }) ?? [];
  const detail = !alignment
    ? `${namedPiece} has no pin to its king.`
    : pinned
      ? `${namedPiece} shields the king on ${alignment.king} from the ${attacker} on ${alignment.source}.`
      : `The ${attacker} on ${alignment.source} attacks ${namedPiece}, but ${joinedAnd(blocks)} ${blocks.length === 1 ? "blocks" : "block"} the line to ${alignment.king}.`;
  const correction =
    options.blocker &&
    alignment &&
    !alignment.blockers.includes(options.blocker)
      ? `${options.blocker} does not block this line. `
      : "";
  const destination = options.destination;
  const distance = (a: Square, b: Square) =>
    Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) +
    Math.abs(Number(a[1]) - Number(b[1]));
  const example = destination
    ? legal.find(({ to }) => to === destination)
    : alignment &&
      legal.toSorted(
        (a, b) =>
          distance(a.to, alignment.king) - distance(b.to, alignment.king),
      )[0];
  if (example) {
    const reason = pinned
      ? example.to === alignment.source
        ? ` because it captures the pinning ${attacker}`
        : ` because the ${PIECE_NAME[piece.type]} stays on the line`
      : "";
    const evidence = alignment
      ? alignmentEvidence(alignment)
      : { squares: [target], arrows: [] };
    return {
      ...answer(
        state,
        correction +
          (destination ? "" : detail + " ") +
          `${example.san} is legal${reason}.`,
      ),
      pinSubject: target,
      evidence: destination
        ? {
            squares: [...new Set([...evidence.squares, destination])],
            arrows: [
              ...evidence.arrows,
              { from: target, to: destination, kind: "preview" },
            ],
          }
        : evidence,
    };
  }

  let moveDetail = "";
  if (destination) {
    if (board.turn() !== piece.color) {
      moveDetail = ` ${sideName(board.turn())} is to move here.`;
    } else {
      const exposed = pinned && new Chess(board.fen());
      if (exposed) exposed.remove(alignment.source);
      moveDetail =
        exposed &&
        exposed
          .moves({ square: target, verbose: true })
          .some(({ to }) => to === destination)
          ? ` Moving to ${destination} would expose the king on ${alignment.king}.`
          : ` There is no legal move from ${target} to ${destination} here.`;
    }
  } else if (pinned && options.asksToLeave && board.turn() === piece.color) {
    moveDetail = ` There is no legal move from ${target} here.`;
  }
  return {
    ...answer(state, correction + detail + moveDetail),
    pinSubject: target,
    evidence: alignment ? alignmentEvidence(alignment) : undefined,
  };
}
