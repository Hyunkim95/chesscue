// What Rook says on the recap, and reads aloud. Unit titles are phrases
// such as "Attack two targets", so the idea is named, not slotted into a
// sentence after "a".
export function recapRookLine(newIdeaTitle: string | undefined): string {
  return newIdeaTitle === undefined
    ? "Every position you look at makes the next one easier to see."
    : `In your own game you found “${newIdeaTitle}”. Next time it shows up, you'll know what to look for.`;
}
