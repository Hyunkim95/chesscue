import "./rook-character.css";

export type RookMood = "idle" | "think" | "happy" | "hmm" | "warm" | "cool";

// Rook, engraved like a figure in a star atlas: a Staunton rook in night
// jade with fine brass line-work, his constellation etched on the body and
// a star over his crown. He has no face: two lantern lights in his arrow
// slits carry the mood. src/assets/brand/rook.svg is the same drawing at
// rest, for places that show him as a picture.
const CROWN = "M26 14H42V23H50V14H70V23H78V14H94V34L88 42H32L26 34Z";
const COLLAR = "M33 42H87V47H33Z";
const BODY =
  "M36 47C38 52 41 56 41 64L39 116C39 121 35 125 30 128H90C85 125 81 121 81 116L79 64C79 56 82 52 84 47Z";
const RING = "M28 128H92V134H28Z";
const FOOT = "M24 134H96L102 146H18Z";
const PLINTH = "M14 146H106V154H14Z";
const SLITS = [
  "M48 85V70A3 3 0 0 1 54 70V85Z",
  "M66 85V70A3 3 0 0 1 72 70V85Z",
];
const ETCH = ["M42 30H78", "M41 55H79", "M40 112H80", "M33 139H87"];
const STARS: readonly (readonly [number, number, number])[] = [
  [50, 96, 1.1],
  [57, 92, 1.5],
  [66, 95, 1.1],
  [70, 104, 1.3],
  [55, 106, 1],
];

function Lantern({ side, x }: { readonly side: string; readonly x: number }) {
  return (
    <g className={`rook-character__eye rook-character__eye--${side}`}>
      <circle className="rook-character__glow" cx={x} cy="77" r="6" />
      <circle className="rook-character__light" cx={x} cy="77" r="1.9" />
    </g>
  );
}

// Rook's body. The mood lights his lanterns; the words live in RookBubble.
// Decorative: the bubble carries the meaning.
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
          <linearGradient id="rook-night" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#2a6b59" />
            <stop offset="0.5" stopColor="#174238" />
            <stop offset="1" stopColor="#0c241e" />
          </linearGradient>
        </defs>
        <g className="rook-character__tower">
          {[PLINTH, FOOT, RING, BODY, COLLAR, CROWN].map((d) => (
            <path key={d} className="rook-character__stone" d={d} />
          ))}
          <path
            className="rook-character__sheen"
            d="M44 50C45 56 46 60 46 66L44 116"
          />
          {ETCH.map((d) => (
            <path key={d} className="rook-character__etch" d={d} />
          ))}
          {SLITS.map((d) => (
            <path key={d} className="rook-character__slit" d={d} />
          ))}
          <Lantern side="left" x={51} />
          <Lantern side="right" x={69} />
          <path
            className="rook-character__chart"
            d="M50 96L57 92L66 95L70 104M57 92L55 106"
          />
          {STARS.map(([x, y, r]) => (
            <circle
              key={`${String(x)}-${String(y)}`}
              className="rook-character__star"
              cx={x}
              cy={y}
              r={r}
            />
          ))}
        </g>
        <path
          className="rook-character__crown-star"
          d="M60 0l1.2 5.3L66 7l-4.8 1.7L60 14l-1.2-5.3L54 7l4.8-1.7Z"
        />
      </svg>
    </div>
  );
}
