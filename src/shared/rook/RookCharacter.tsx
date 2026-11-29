import "./rook-character.css";

export type RookMood = "idle" | "think" | "happy" | "hmm" | "warm" | "cool";

// The caller's mood selects the pose. The bubble carries the meaning.
export function RookCharacter({
  mood,
  size = "md",
}: {
  readonly mood: RookMood;
  readonly size?: "md" | "lg";
}) {
  return (
    <div
      className={`rook-character rook-character--${mood} rook-character--${size}`}
      data-mood={mood}
      aria-hidden="true"
    >
      <div className="rook-character__actor">
        <div className="rook-character__pose">
          <div className="rook-character__eyes">
            <span className="rook-character__pupil rook-character__pupil--left" />
            <span className="rook-character__pupil rook-character__pupil--right" />
          </div>
        </div>
      </div>
    </div>
  );
}
