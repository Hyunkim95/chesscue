import { Chess, type Color, type Move, type Square } from "chess.js";

// "Calculate it" (owner decision, 29 November 2026): a moment from the
// player's own game whose best line a person can follow, a short forcing
// line that wins something, becomes a Calculate puzzle; a one-move win stays
// a Spot puzzle. The four tests come from research_notes/positional-reasons:
//   1. a visible start: the first move checks, captures or threatens;
//   2. forcing: every one of the player's moves up to the payoff checks,
//      captures or makes a new threat;
//   3. short: the payoff lands on the player's second or third move;
//   4. concrete: mate, or a gain of at least two points that still holds a
//      move later.

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 } as const;
// The earliest and latest player move the payoff may land on.
const FIRST_PAYOFF = 2;
const LAST_PAYOFF = 3;
const MIN_GAIN = 2;

function material(board: Chess, color: Color): number {
  let sum = 0;
  for (const row of board.board())
    for (const piece of row)
      if (piece) sum += (piece.color === color ? 1 : -1) * VALUE[piece.type];
  return sum;
}

// Enemy pieces the mover attacks that are loose or worth more than their
// cheapest attacker.
function targets(board: Chess, mover: Color): Set<Square> {
  const enemy: Color = mover === "w" ? "b" : "w";
  const found = new Set<Square>();
  for (const row of board.board())
    for (const piece of row) {
      if (piece?.color !== enemy || piece.type === "k") continue;
      const attackers = board.attackers(piece.square, mover);
      if (attackers.length === 0) continue;
      const cheapest = Math.min(
        ...attackers.map((square) => {
          const attacker = board.get(square);
          return attacker ? VALUE[attacker.type] : 0;
        }),
      );
      const defended = board.attackers(piece.square, enemy).length > 0;
      if (!defended || VALUE[piece.type] > cheapest) found.add(piece.square);
    }
  return found;
}

// With the mover to play again, is there a mate in one?
function threatensMate(fen: string, mover: Color): boolean {
  const fields = fen.split(" ");
  fields[1] = mover;
  fields[3] = "-";
  let board: Chess;
  try {
    board = new Chess(fields.join(" "));
  } catch {
    return false;
  }
  if (board.inCheck()) return false;
  return board.moves({ verbose: true }).some((move) => {
    board.move(move);
    const mate = board.isCheckmate();
    board.undo();
    return mate;
  });
}

interface Step {
  readonly move: Move;
  readonly forcing: boolean;
  readonly mate: boolean;
  readonly fenAfter: string;
}

function replay(fen: string, line: readonly string[]): Step[] | undefined {
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return undefined;
  }
  const steps: Step[] = [];
  for (const uci of line) {
    const before = targets(board, board.turn());
    let move: Move;
    try {
      move = board.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        ...(uci.length > 4 ? { promotion: uci.slice(4) } : {}),
      });
    } catch {
      break;
    }
    const after = targets(board, move.color);
    const newTarget = [...after].some(
      (square) => !before.has(square) && square !== move.to,
    );
    steps.push({
      move,
      forcing:
        board.inCheck() ||
        move.captured !== undefined ||
        newTarget ||
        threatensMate(board.fen(), move.color),
      mate: board.isCheckmate(),
      fenAfter: board.fen(),
    });
  }
  return steps;
}

// Whether the best line from this position is a Calculate puzzle.
export function isCalculateLine(fen: string, line: readonly string[]): boolean {
  const steps = replay(fen, line);
  const [first] = steps ?? [];
  if (!steps || !first) return false;
  const player = first.move.color;
  const start = material(new Chess(fen), player);
  const gainAt = (index: number) => {
    const step = steps[Math.min(index, steps.length - 1)];
    return step ? material(new Chess(step.fenAfter), player) - start : 0;
  };
  for (
    let index = 0, playerMove = 1;
    index < steps.length;
    index += 2, playerMove++
  ) {
    if (playerMove > LAST_PAYOFF) return false;
    const step = steps[index];
    if (!step?.forcing) return false;
    // After the reply, and still a move later, so a trade is not a gain.
    const paid =
      step.mate ||
      (gainAt(index + 1) >= MIN_GAIN && gainAt(index + 3) >= MIN_GAIN);
    if (paid) return playerMove >= FIRST_PAYOFF;
  }
  return false;
}
