// Today turns typed and spoken requests into one of these bounded intents.
// Availability is checked against the current position and installed content.
export const todayPracticePlaybook = {
  id: "today-practice",
  version: 2,
  actions: {
    pick: {
      label: "Find me something to practise",
      summary: "something to practise",
      action: { kind: "open-today" },
      unavailable: "I don’t have a position ready on Today.",
    },
    calculate: {
      label: "Practise calculating a line in my head",
      summary: "calculating",
      action: { kind: "open-game-position", exercise: "calculate" },
      unavailable:
        "I haven't found a checked line to calculate in your games yet.",
    },
    danger: {
      label: "Practise spotting what's in danger",
      summary: "what's in danger",
      action: { kind: "open-game-position", exercise: "danger" },
      unavailable:
        "I haven't found a checked threat-spotting position in your games yet.",
    },
    fork: {
      label: "Practise forks and double attacks",
      summary: "forks",
      action: { kind: "open-tactic", unitId: "double-attack", motif: "fork" },
      unavailable: "I don't have a checked fork position available right now.",
    },
    blindfold: {
      label: "Open Play to choose a blindfold game",
      summary: "blindfold",
      action: { kind: "navigate", destination: "play" },
    },
    play: {
      label: "Play a game",
      summary: "a game",
      action: { kind: "navigate", destination: "play" },
    },
    import: {
      label: "Import my games",
      summary: "import games",
      action: { kind: "navigate", destination: "import" },
    },
    progress: {
      label: "See my progress",
      summary: "progress",
      action: { kind: "navigate", destination: "sky" },
    },
    games: {
      label: "Open the Games tab",
      summary: "games",
      action: { kind: "navigate", destination: "games" },
    },
    profile: {
      label: "Open my profile",
      summary: "profile",
      action: { kind: "navigate", destination: "profile" },
    },
  },
} as const;

export type PracticeGoal = keyof typeof todayPracticePlaybook.actions;

export const practiceControls = Object.entries(
  todayPracticePlaybook.actions,
).map(([id, { label }]) => ({ id, label }));

export function isPracticeGoal(id: string): id is PracticeGoal {
  return Object.hasOwn(todayPracticePlaybook.actions, id);
}

// Most specific first: "play blind" is blindfold, not play.
const WORDING: readonly (readonly [PracticeGoal, RegExp])[] = [
  ["blindfold", /\bblind(fold)?\b/i],
  [
    "fork",
    /\b(?:practi[cs](?:e|ing)|drill|train|work on)\b.*\b(?:forks?|double[\s-]+attacks?)\b/i,
  ],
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

const SCREEN_GOALS = new Map<string, PracticeGoal>([
  ["play", "play"],
  ["sky", "progress"],
  ["games", "games"],
  ["profile", "profile"],
]);

export function readPracticeGoal(text: string): PracticeGoal | undefined {
  const screen = text
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/^please[\s,]+|[\s,]+please$/g, "")
    .replace(
      /^(?:open|show(?: me)?|go(?: back)? to|take me to|switch to)\s+/,
      "",
    )
    .replace(/^(?:the|my)\s+/, "")
    .replace(/\s+(?:tab|screen|page)$/, "");
  return (
    SCREEN_GOALS.get(screen) ??
    WORDING.find(([, pattern]) => pattern.test(text))?.[0]
  );
}
