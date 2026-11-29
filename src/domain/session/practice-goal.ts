// "What should I work on?" on Today: the player says what they want in
// their own words and Rook takes them there. Code reads clear wording; a
// model may only choose one of these destinations, and code acts.
export const practiceGoals = [
  "pick",
  "calculate",
  "danger",
  "blindfold",
  "play",
  "import",
  "progress",
] as const;

export type PracticeGoal = (typeof practiceGoals)[number];

// The destinations as the model reads them.
export const practiceControls: readonly {
  readonly id: PracticeGoal;
  readonly label: string;
}[] = [
  { id: "pick", label: "Find me something to practise" },
  { id: "calculate", label: "Practise calculating a line in my head" },
  { id: "danger", label: "Practise spotting what's in danger" },
  { id: "blindfold", label: "Play a blindfold game" },
  { id: "play", label: "Play a game" },
  { id: "import", label: "Import my games" },
  { id: "progress", label: "See my progress" },
];

export function isPracticeGoal(id: string): id is PracticeGoal {
  return practiceGoals.some((goal) => goal === id);
}

// Most specific first: "play blind" is blindfold, not play.
const WORDING: readonly (readonly [PracticeGoal, RegExp])[] = [
  ["blindfold", /\bblind(fold)?\b/i],
  [
    "calculate",
    /\bcalculat|\bvisuali[sz]|in my head|moves? ahead|think ahead|see (the )?lines?\b/i,
  ],
  [
    "danger",
    /\bhang(ing|s)?\b|\bblunder|\bthreat|\bdanger|\bloose pieces?|lose (my )?pieces/i,
  ],
  ["import", /\bimport\b|\b(lichess|chess\.com)\b|bring (in )?my games/i],
  ["progress", /\bprogress\b|how am i doing|\bmy sky\b|\bimprov(ing|ed)\b/i],
  ["play", /\b(let'?s )?play (a |another )?game\b|\bplay against\b/i],
  [
    "pick",
    /what (should|do|can) i (practi[cs]e|work on|do)|don'?t know what|what to (practi[cs]e|work on)|surprise me|pick (one|something)|where (do|should) i start/i,
  ],
];

export function readPracticeGoal(text: string): PracticeGoal | undefined {
  return WORDING.find(([, pattern]) => pattern.test(text))?.[0];
}
