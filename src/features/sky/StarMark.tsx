import type { StarState } from "../../domain/progress";

// The slow rays behind the newest star, as the star ignites in the film.
export function StarRays() {
  return (
    <g className="sky-rays" aria-hidden="true">
      <circle className="sky-rays__halo" r="13" />
      {Array.from({ length: 10 }, (_, index) => (
        <path
          key={index}
          d="M0-4 1.3-28-1.3-28Z"
          transform={`rotate(${String(index * 36)})`}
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
