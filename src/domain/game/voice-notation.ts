const rankWords = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
];

export function voiceNotation(text: string): string {
  return text
    .toLowerCase()
    .replace(
      /\b([a-h])\s+(one|two|three|four|five|six|seven|eight|[1-8])\b/g,
      (_, file: string, rank: string) =>
        file + String(Number(rank) || rankWords.indexOf(rank) + 1),
    );
}
