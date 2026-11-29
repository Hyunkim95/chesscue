import type { CSSProperties } from "react";

import { pieceConstellations, type PieceName } from "./piece-constellations";
import "./constellation-loader.css";

const ORDER: readonly PieceName[] = ["knight", "rook", "queen", "king"];

// A wait while Rook works on a long job: a chess piece traced in stars, one
// star at a time, then its figure glows in; the next piece follows. The same
// constellations open and close the film. Decorative: the caller names the
// job for screen readers.
export function ConstellationLoader({
  size = 160,
}: {
  readonly size?: number;
}) {
  return (
    <svg
      className="constellation-loader"
      viewBox="-60 -60 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      {ORDER.map((name, piece) => {
        const { stars, outline } = pieceConstellations[name];
        const line = `M${stars.map(([x, y]) => `${String(x)} ${String(y)}`).join("L")}Z`;
        const brightest = stars.find(([, , b]) => b === 2) ?? stars[0];
        return (
          <g
            key={name}
            className="constellation-loader__piece"
            style={{ "--piece": String(piece) } as CSSProperties}
          >
            <path className="constellation-loader__figure" d={outline} />
            <path
              className="constellation-loader__lines"
              d={line}
              pathLength={1}
            />
            {stars.map(([x, y, b], index) => (
              <circle
                key={index}
                className="constellation-loader__star"
                cx={x}
                cy={y}
                r={1.3 + b * 0.7}
                style={{ "--star": String(index) } as CSSProperties}
              />
            ))}
            {brightest && (
              <path
                className="constellation-loader__glint"
                d="M0-9 .8-.8 9 0 .8.8 0 9-.8.8-9 0-.8-.8Z"
                transform={`translate(${String(brightest[0])} ${String(brightest[1])})`}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
