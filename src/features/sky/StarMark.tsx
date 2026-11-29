import { useId } from "react";
import type { StarState } from "../../domain/progress";

export function StarRays({ state }: { readonly state: StarState }) {
  const id = useId();
  const halo = `${id}-halo`;
  const ray = `${id}-ray`;

  return (
    <g className={`sky-rays sky-rays--${state}`} aria-hidden="true">
      <defs>
        <radialGradient id={halo}>
          <stop stopColor="currentColor" stopOpacity=".6" />
          <stop offset=".38" stopColor="currentColor" stopOpacity=".23" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ray} x2="0" y1="1" y2="0">
          <stop stopColor="currentColor" stopOpacity=".58" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle r="40" fill={`url(#${halo})`} />
      <circle className="sky-rays__orbit" r="19" />
      <circle className="sky-rays__orbit sky-rays__orbit--outer" r="24" />
      {Array.from({ length: 10 }, (_, index) => (
        <path
          key={index}
          d={index % 2 === 0 ? "M0 0 2-37-2-37Z" : "M0 0 1.5-28-1.5-28Z"}
          fill={`url(#${ray})`}
          transform={`rotate(${String(10 + index * 36)})`}
        />
      ))}
    </g>
  );
}

export function StarMark({ state }: { readonly state: StarState }) {
  return (
    <g className={`sky-mark sky-mark--${state}`} aria-hidden="true">
      {state === "shining" ? (
        <>
          <path
            className="sky-mark__soft"
            d="M0-5 1-1 5 0 1 1 0 5-1 1-5 0-1-1Z"
            transform="rotate(45)"
          />
          <path d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2Z" />
        </>
      ) : state === "spotted" ? (
        <path d="M0-5.5 5.5 0 0 5.5-5.5 0Z" />
      ) : (
        <circle r={state === "missed" ? 4.5 : 2.8} />
      )}
    </g>
  );
}
