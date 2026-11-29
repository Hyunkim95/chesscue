import { Chess, type Square } from "chess.js";

import type { BoardArrow } from "./board-move-cues";
import {
  capturedSquare,
  joinedAnd,
  kingAlignment,
  opponent,
  PIECE_NAME,
} from "./board-relations";

interface CaptureClaim {
  readonly text: string;
  readonly squares: readonly Square[];
  readonly arrows: readonly BoardArrow[];
}

// Check the actual capture first. Geometry only explains a failed legal
// capture, and a legal counter-capture demonstrates a reply, not a verdict.
export function checkCaptureClaim(
  board: Chess,
  target: Square,
  from?: Square,
): CaptureClaim {
  const targetPiece = board.get(target);
  if (targetPiece?.type === "k")
    return {
      text: "A king can be checked or checkmated. It stays on the board.",
      squares: [target],
      arrows: [],
    };

  const captures = board
    .moves({ verbose: true })
    .filter(
      (move) =>
        (from === undefined || from === move.from) &&
        move.captured !== undefined &&
        (target === capturedSquare(move) ||
          (move.isEnPassant() && target === move.to)),
    );
  const [capture] = captures;
  if (capture && captures.length === 1) {
    const after = new Chess(capture.after);
    const reply = after
      .moves({ verbose: true })
      .find(
        (move) =>
          move.captured !== undefined && capturedSquare(move) === capture.to,
      );
    const side = after.turn() === "w" ? "White" : "Black";
    const detail = after.isCheckmate()
      ? `${capture.san} is legal and gives checkmate.`
      : reply
        ? `${capture.san} is legal. ${side} can take back with the ${PIECE_NAME[reply.piece]} on ${reply.from}.`
        : `${capture.san} is legal. ${side} has no immediate recapture on ${capture.to}.`;
    return {
      text: detail,
      squares: [
        ...new Set([
          capture.from,
          target,
          capture.to,
          capturedSquare(capture),
          ...(reply ? [reply.from] : []),
        ]),
      ],
      arrows: [
        { from: capture.from, to: capture.to, kind: "attack" },
        ...(reply
          ? [{ from: reply.from, to: reply.to, kind: "reply" as const }]
          : []),
      ],
    };
  }
  if (capture) {
    const examples = captures.slice(0, 3);
    return {
      text: `Legal captures include ${joinedAnd(examples.map(({ san }) => san))}. Which one would you like to check?`,
      squares: [target],
      arrows: examples.map((move) => ({
        from: move.from,
        to: move.to,
        kind: "attack",
      })),
    };
  }

  if (!targetPiece || targetPiece.color === board.turn())
    return {
      text: targetPiece
        ? `The ${PIECE_NAME[targetPiece.type]} on ${target} belongs to the side to move.`
        : `There is no piece to capture on ${target}.`,
      squares: [target],
      arrows: [],
    };

  const attackers = board.attackers(target, board.turn());
  const [attacker] = from
    ? attackers.filter((square) => square === from)
    : attackers;
  const piece = attacker && board.get(attacker);
  if (!attacker || !piece)
    return {
      text: from
        ? `There is no legal capture from ${from} onto ${target}.`
        : `There is no legal capture on ${target} from this position.`,
      squares: [target],
      arrows: [],
    };

  const alignment = kingAlignment(board, attacker);
  const pinner = alignment && board.get(alignment.source);
  const caption = `The ${PIECE_NAME[piece.type]} on ${attacker} attacks ${target}, but it can’t capture there.`;
  const attack: BoardArrow = { from: attacker, to: target, kind: "attack" };
  const moved = new Chess(board.fen());
  moved.remove(attacker);
  moved.put(piece, target);
  if (piece.type === "k") {
    const enemy = opponent(piece.color);
    const side = enemy === "w" ? "White" : "Black";
    const defenders = moved
      .attackers(target, enemy)
      .flatMap((square) => {
        const defender = moved.get(square);
        return defender
          ? [{ square, label: `${PIECE_NAME[defender.type]} on ${square}` }]
          : [];
      })
      .slice(0, 2);
    const [defender] = defenders;
    if (defender)
      return {
        text: `The king on ${attacker} can’t take the ${PIECE_NAME[targetPiece.type]} on ${target}. ${
          defenders.length === 1
            ? `${side}’s ${defender.label} guards ${target}.`
            : `${side}’s ${joinedAnd(defenders.map(({ label }) => label))} guard ${target}.`
        }`,
        squares: [attacker, target, ...defenders.map(({ square }) => square)],
        arrows: defenders.map(({ square }) => ({
          from: square,
          to: target,
          kind: "attack",
        })),
      };
  }
  if (alignment && pinner && alignment.blockers.length === 0) {
    if (
      moved
        .attackers(alignment.king, opponent(piece.color))
        .includes(alignment.source)
    )
      return {
        text: `${caption} Moving it would expose the king on ${alignment.king} to the ${PIECE_NAME[pinner.type]} on ${alignment.source}.`,
        squares: [attacker, target, alignment.source, alignment.king],
        arrows: [
          attack,
          { from: alignment.source, to: alignment.king, kind: "attack" },
        ],
      };
  }
  return { text: caption, squares: [attacker, target], arrows: [attack] };
}
