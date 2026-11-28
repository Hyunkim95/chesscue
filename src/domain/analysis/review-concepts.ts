// A small chess reference for concept questions in Review. The examples
// describe their own positions, so answering never changes the player's board.
export const REVIEW_CONCEPT_IDS = [
  "absolute-pin",
  "fork",
  "outpost",
  "open-file",
  "half-open-file",
  "stalemate",
] as const;

export const REVIEW_CONCEPT_VIEWS = [
  "definition",
  "example",
  "contrast",
  "test",
] as const;

export type ReviewConcept = (typeof REVIEW_CONCEPT_IDS)[number];
export type ReviewConceptView = (typeof REVIEW_CONCEPT_VIEWS)[number];

interface ConceptReference extends Readonly<Record<ReviewConceptView, string>> {
  readonly aliases: readonly string[];
}

export const REVIEW_CONCEPTS: Readonly<
  Record<ReviewConcept, ConceptReference>
> = {
  "absolute-pin": {
    aliases: ["pin", "absolute pin", "pin to the king"],
    definition:
      "An absolute pin ties a piece to its king. Any move that exposes the king to check is illegal.",
    example:
      "In the opening position after 1.e4 e5 2.Nf3 Nc6 3.Bb5 d6, the bishop on b5 pins the knight on c6 to the king on e8.",
    contrast:
      "Before Black plays d6, the pawn on d7 shields the king on e8. The bishop attacks the knight on c6, and the knight can still leave with Nce7.",
    test: "Trace the attacker’s line through the piece to its king. Check whether moving the piece would expose the king to check.",
  },
  fork: {
    aliases: ["fork", "knight fork", "double attack"],
    definition:
      "A fork is one piece attacking two or more targets at once. It can win material when the opponent cannot save both targets.",
    example:
      "A white knight on c7 can attack the black king on e8 and a black rook on a8 at the same time. If the king must move and the rook stays undefended, the knight can take the rook.",
    contrast:
      "Two attacks from two different knights are separate threats. A fork comes from the same piece.",
    test: "Trace the attacker’s moves to both targets. Check whether the opponent can capture the attacker or save both targets in one turn.",
  },
  outpost: {
    aliases: ["outpost", "knight outpost"],
    definition:
      "An outpost is a square where a piece can settle without an enemy pawn driving it away. A knight often uses one.",
    example:
      "A white knight on e5 backed by a white pawn on d4 has an outpost if Black has no pawn on either adjacent file that can drive the knight away.",
    contrast:
      "A white knight on e5 can be chased by a black pawn on f6. A forward square alone does not make an outpost.",
    test: "Look at the opponent’s pawns on the two adjacent files. Can either pawn advance far enough to attack the square?",
  },
  "open-file": {
    aliases: ["open file", "open column"],
    definition:
      "An open file has no pawns from either side. A rook can use it to reach deeper squares when the path is clear.",
    example:
      "A rook on d1 occupies an open file if neither player has a pawn anywhere on the d-file.",
    contrast:
      "An open file has no pawns from either side. If only the opponent has a pawn on it, it is half-open for you.",
    test: "Scan all eight squares of the file. It is open when neither side has a pawn on it.",
  },
  "half-open-file": {
    aliases: [
      "half-open file",
      "half open file",
      "semi-open file",
      "semi open file",
    ],
    definition:
      "A half-open file has none of your pawns and at least one of your opponent’s pawns. A rook can use it to put pressure on that pawn.",
    example:
      "With a black rook on d8 and a white pawn on d2 as the only pawn on the d-file, the file is half-open for Black.",
    contrast:
      "An open file has no pawns from either side. A half-open file has opposing pawns and none of yours.",
    test: "Pick a side and scan the whole file. A half-open file has no pawn of that side and at least one pawn of the other side.",
  },
  stalemate: {
    aliases: ["stalemate", "stalemated"],
    definition:
      "Stalemate is a draw. The side to move has no legal moves and its king is safe from check.",
    example:
      "With White’s king on f7 and queen on b1 against Black’s king on h8, it is stalemate if Black is to move.",
    contrast:
      "A queen on g7 in that same position gives checkmate. The black king has no moves in either case. The queen only gives check from g7.",
    test: "Check the king first, then check for any legal move by its side. No legal move means stalemate when the king is safe, and checkmate when the king is in check.",
  },
};

export function definitionConcept(text: string): ReviewConcept | undefined {
  const term = /^(?:whats|what is|define)\s+(?:an?\s+)?(.+)$/.exec(text)?.[1];
  return REVIEW_CONCEPT_IDS.find(
    (concept) =>
      term !== undefined && REVIEW_CONCEPTS[concept].aliases.includes(term),
  );
}
