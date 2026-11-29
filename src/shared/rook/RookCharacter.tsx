import "./rook-character.css";

export type RookMood = "idle" | "think" | "happy" | "hmm" | "warm" | "cool";

// Rook's tower, drawn in the night-sky style of the film: a jade body with
// brass line-work, a small constellation on his chest and a star that
// twinkles over his crown. src/assets/brand/rook.svg is the same drawing at
// rest, for places that show him as a picture.
const CROWN =
  "M20 31q0-7 7-7h11q7 0 7 7v8h5v-8q0-7 7-7h6q7 0 7 7v8h5v-8q0-7 7-7h11q7 0 7 7v25H20Z";
const BODY = "M27 62h66c3 26 3 50 6 74H21c3-24 3-48 6-74Z";
const COLLAR = "M21 50h78q6 0 6 6t-6 6H21q-6 0-6-6t6-6Z";
const BASE = "M20 134h80l7 10H13Z";
const PLINTH = "M12 144h96q5 0 5 5v6q0 5-5 5H12q-5 0-5-5v-6q0-5 5-5Z";
const DOOR = "M54 136v-6a6 6 0 0 1 12 0v6";
const CHEST: readonly (readonly [number, number])[] = [
  [46, 113],
  [54, 107],
  [65, 110],
  [73, 117],
];

function Eye({ x, mood }: { readonly x: number; readonly mood: RookMood }) {
  const y = 86;
  if (mood === "happy")
    return (
      <path
        className="rook-character__eye rook-character__eye--arc"
        d={`M${String(x - 7)} ${String(y + 2)}q7-10 14 0`}
      />
    );
  if (mood === "warm")
    return (
      <path
        className="rook-character__eye rook-character__eye--arc"
        d={`M${String(x - 7)} ${String(y - 2)}q7 8 14 0`}
      />
    );
  if (mood === "cool" || (mood === "hmm" && x < 60))
    return (
      <path
        className="rook-character__eye rook-character__eye--arc"
        d={`M${String(x - 6)} ${String(y)}h12`}
      />
    );
  const look = mood === "think" ? { dx: 2, dy: -3 } : { dx: 0, dy: 0 };
  return (
    <g
      className="rook-character__eye"
      transform={`translate(${String(x + look.dx)} ${String(y + look.dy)})`}
    >
      <circle className="rook-character__glow" r="10" />
      <circle className="rook-character__pupil" r="6.4" />
      <circle className="rook-character__shine" cx="2" cy="-2.2" r="2" />
    </g>
  );
}

// Rook's body. The mood drives the star eyes and pose; the words live in
// RookBubble. Decorative: the bubble carries the meaning.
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
      <svg viewBox="0 0 120 170" focusable="false">
        <defs>
          <linearGradient id="rook-jade" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#3f9a80" />
            <stop offset="0.55" stopColor="#1f5a4a" />
            <stop offset="1" stopColor="#123a30" />
          </linearGradient>
        </defs>
        <g className="rook-character__tower">
          <path className="rook-character__stone" d={PLINTH} />
          <path className="rook-character__stone" d={BASE} />
          <path className="rook-character__stone" d={BODY} />
          <path className="rook-character__stone" d={COLLAR} />
          <path className="rook-character__stone" d={CROWN} />
          <path
            className="rook-character__sheen"
            d="M31 64h7q-2 34 0 68h-8q2-34 1-68Z"
          />
          <path className="rook-character__line" d={DOOR} />
          <path
            className="rook-character__chest"
            d={`M${CHEST.map(([x, y]) => `${String(x)} ${String(y)}`).join("L")}`}
          />
          {CHEST.map(([x, y], index) => (
            <circle
              key={index}
              className="rook-character__chest-star"
              cx={x}
              cy={y}
              r={index === 1 ? 2.2 : 1.5}
            />
          ))}
          <Eye x={45} mood={mood} />
          <Eye x={75} mood={mood} />
          {(mood === "happy" || mood === "warm") && (
            <>
              <ellipse
                className="rook-character__blush"
                cx="33"
                cy="99"
                rx="6"
                ry="3"
              />
              <ellipse
                className="rook-character__blush"
                cx="87"
                cy="99"
                rx="6"
                ry="3"
              />
            </>
          )}
          <path
            className="rook-character__mouth"
            d={
              mood === "happy"
                ? "M52 100q8 9 16 0"
                : mood === "hmm"
                  ? "M55 103q5-3 10 0"
                  : mood === "warm"
                    ? "M53 100q7 6 14 0"
                    : "M55 101q5 4 10 0"
            }
          />
        </g>
        <path
          className="rook-character__crown-star"
          d="M60 2l2 7.5L70 12l-8 2.5L60 22l-2-7.5L50 12l8-2.5Z"
        />
        {mood === "think" && (
          <g className="rook-character__orbit">
            <path d="M0-5 1.1-1.1 5 0 1.1 1.1 0 5-1.1 1.1-5 0-1.1-1.1Z" />
          </g>
        )}
      </svg>
    </div>
  );
}
