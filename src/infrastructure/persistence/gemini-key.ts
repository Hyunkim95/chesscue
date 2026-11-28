// Players no longer bring a Gemini key: cloud Gemini runs through Firebase AI
// Logic (owner decision, 28 November 2026, evening). A key saved by the
// earlier build stays in this browser until removed, so it is removed here.
const GEMINI_KEY_STORAGE = "gemini-api-key";

export function forgetSavedGeminiKey(): void {
  try {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // Nothing was stored, or storage is blocked.
  }
}
