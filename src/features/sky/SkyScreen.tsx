import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import "@fontsource/newsreader/latin-600-italic.css";

import type {
  MomentAttemptRecord,
  StarState,
  unitHistory,
} from "../../domain/progress";
import type { SkyGameReview } from "../../domain/progress/sky-game-review";
import { Button } from "../../shared/ui/primitives";
import { playSound } from "../../shared/ui/sound-effects";
import { useMediaQuery } from "../../shared/ui/use-media-query";
import { RookCharacter } from "../../shared/rook/RookCharacter";
import { useRookCompanion } from "../../shared/rook/rook-companion-state";
import { constellationFor } from "./constellations";
import { StarMark, StarRays } from "./StarMark";
import { isLit, starLabels } from "./star-state";
import { StarSheet } from "./StarSheet";
import "./sky.css";

interface SkyUnit {
  readonly unitId: string;
  readonly title: string;
}

export interface SkyScreenProps {
  readonly stages: readonly {
    readonly stageId: string;
    readonly title: string;
    readonly units: readonly SkyUnit[];
  }[];
  readonly stars: ReadonlyMap<string, StarState>;
  readonly newestStar: string | undefined;
  readonly history: (unitId: string) => ReturnType<typeof unitHistory>;
  readonly onLook: (source: MomentAttemptRecord["source"]) => void;
  readonly gameReview?: SkyGameReview | undefined;
  readonly followUp?: MomentAttemptRecord["source"] | undefined;
  readonly soundHistoryKey?: string | undefined;
}

const chartWidth = 288;
const legend = ["not-seen", "missed", "spotted", "shining"] as const;

function backgroundStars() {
  let seed = 7;
  function next() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  return Array.from({ length: 220 }, () => ({
    widthFraction: next(),
    heightFraction: next(),
    radius: 0.35 + next() * 0.9,
    opacity: 0.15 + next() * 0.35,
  }));
}

const dust = backgroundStars();

// Phones stack the constellations; wide screens set them out in a grid.
function layOutSky(stages: SkyScreenProps["stages"], columns: number) {
  let chartHeight = 0;
  let rowHeight = 0;
  const constellations = stages.map((stage, index) => {
    const layout = constellationFor(stage.stageId, index, stage.units.length);
    const column = index % columns;
    if (column === 0) {
      chartHeight += rowHeight;
      rowHeight = 0;
    }
    rowHeight = Math.max(rowHeight, layout.height);
    return { ...stage, layout, top: chartHeight, left: column * chartWidth };
  });
  chartHeight += rowHeight;
  return {
    constellations,
    chartHeight: Math.max(chartHeight, 440),
    width: chartWidth * columns,
  };
}

export function SkyScreen({
  stages,
  stars,
  newestStar,
  history,
  onLook,
  gameReview,
  followUp,
  soundHistoryKey,
}: SkyScreenProps) {
  const companion = useRookCompanion();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const deferredId = useDeferredValue(selectedId);
  const moments = useMemo(
    () =>
      selectedId !== null && deferredId === selectedId
        ? history(selectedId)
        : undefined,
    [deferredId, history, selectedId],
  );
  const chartRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  const wide = useMediaQuery("(min-width: 960px)");
  const { constellations, chartHeight, width } = layOutSky(
    stages,
    wide ? 2 : 1,
  );

  const units = stages.flatMap(({ units }) => units);
  const selected = units.find(({ unitId }) => unitId === selectedId);
  const reviewIdeas = [
    {
      summary: gameReview?.strength,
      label: "What went well",
      verb: "Played",
      state: "shining",
    },
    {
      summary: gameReview?.focus,
      label: "Next to practise",
      verb: "Missed",
      state: "missed",
    },
  ] as const;
  const hasReview = (gameReview?.strength ?? gameReview?.focus) !== undefined;
  const selectedFocus =
    selectedId === gameReview?.focus?.unitId ? gameReview.focus : undefined;
  const litCount = units.filter(({ unitId }) =>
    isLit(stars.get(unitId)),
  ).length;
  const shiningCount = units.filter(
    ({ unitId }) => stars.get(unitId) === "shining",
  ).length;
  const empty = units.every(
    ({ unitId }) => (stars.get(unitId) ?? "not-seen") === "not-seen",
  );

  useEffect(() => {
    if (!soundHistoryKey) return;
    const shining = stages.flatMap(({ units }) =>
      units.flatMap(({ unitId }) =>
        stars.get(unitId) === "shining" ? [`star:${unitId}`] : [],
      ),
    );
    const completed = stages.flatMap(({ stageId, units }) =>
      units.length > 0 && units.every(({ unitId }) => isLit(stars.get(unitId)))
        ? [`stage:${stageId}`]
        : [],
    );
    try {
      const raw: unknown = JSON.parse(
        localStorage.getItem(soundHistoryKey) ?? "[]",
      );
      const seen = new Set(
        Array.isArray(raw)
          ? raw.filter((item): item is string => typeof item === "string")
          : [],
      );
      const newStage = completed.some((milestone) => !seen.has(milestone));
      const newStar = shining.some((milestone) => !seen.has(milestone));
      if (!newStage && !newStar) return;
      localStorage.setItem(
        soundHistoryKey,
        JSON.stringify([...new Set([...seen, ...completed, ...shining])]),
      );
      playSound(newStage ? "constellationComplete" : "starShines");
    } catch {
      // Play a milestone only when we can remember it across visits.
    }
  }, [soundHistoryKey, stages, stars]);

  useLayoutEffect(() => {
    const chart = chartRef.current;
    const button = chart?.querySelector(".sky-star--newest button");
    if (!chart || !button) return;

    const bounds = chart.getBoundingClientRect();
    const star = button.getBoundingClientRect();
    chart.scrollTop +=
      star.top + star.height / 2 - bounds.top - bounds.height / 2;
  }, [newestStar, chartHeight]);

  useLayoutEffect(() => {
    if (selected) return;
    openerRef.current?.focus({ preventScroll: true });
    openerRef.current = null;
  }, [selected]);

  function openStar(unitId: string, opener: HTMLButtonElement) {
    openerRef.current = opener;
    setSelectedId(unitId);
  }

  return (
    <section className="sky-screen" aria-label="Your sky">
      <header className="sky-header">
        <h1>Your sky</h1>
        <p>
          <strong>{litCount}</strong> of {units.length} ideas spotted ·{" "}
          <strong>{shiningCount}</strong> shining
        </p>
        <ul className="sky-legend" aria-label="Star states">
          {legend.map((state) => (
            <li key={state}>
              <svg viewBox="-10 -10 20 20" aria-hidden="true">
                <StarMark state={state} />
              </svg>
              {starLabels[state]}
            </li>
          ))}
        </ul>
      </header>

      {hasReview && (
        <section
          className="sky-game-review"
          aria-labelledby="sky-game-review-title"
          inert={selected !== undefined}
        >
          <h2 id="sky-game-review-title">From your games</h2>
          <div className="sky-game-review__ideas">
            {reviewIdeas.map(({ summary, label, verb, state }) => {
              const unit = units.find(
                ({ unitId }) => unitId === summary?.unitId,
              );
              if (!unit || !summary) return null;
              return (
                <Button
                  key={label}
                  variant="ghost"
                  className="sky-game-review__idea"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    openStar(unit.unitId, event.currentTarget);
                  }}
                >
                  <span className="sky-game-review__label">
                    <svg viewBox="-10 -10 20 20" aria-hidden="true">
                      <StarMark state={state} />
                    </svg>
                    {label}
                  </span>
                  <strong>{unit.title}</strong>
                  <small>
                    {verb} in {summary.games}{" "}
                    {summary.games === 1 ? "game" : "games"}
                  </small>
                </Button>
              );
            })}
          </div>
        </section>
      )}

      <div className="sky-region">
        <div
          className="sky-chart"
          ref={chartRef}
          inert={selected !== undefined}
        >
          {empty && (
            <div className="sky-empty">
              {!companion && <RookCharacter mood="idle" />}
              <p>Spot your first idea and the first star appears here.</p>
            </div>
          )}
          <svg
            className="sky-svg"
            viewBox={`0 0 ${String(width)} ${String(chartHeight)}`}
            role="group"
            aria-label="Curriculum star chart"
          >
            {dust.map(
              ({ widthFraction, heightFraction, radius, opacity }, index) => (
                <circle
                  key={index}
                  className="sky-dust"
                  cx={widthFraction * width}
                  cy={heightFraction * chartHeight}
                  r={radius}
                  opacity={opacity}
                  aria-hidden="true"
                />
              ),
            )}
            {constellations.map(
              ({ stageId, title, units, layout, top, left }) => {
                const count = units.filter(({ unitId }) =>
                  isLit(stars.get(unitId)),
                ).length;

                return (
                  <g
                    key={stageId}
                    transform={`translate(${String(left)} ${String(top)})`}
                  >
                    <text
                      className="sky-stage-title"
                      x={layout.label === "start" ? 12 : 276}
                      y={21}
                      textAnchor={layout.label}
                    >
                      {title} · {count}/{units.length}
                    </text>
                    {layout.edges.map(([start, end]) => {
                      const a = layout.points[start];
                      const b = layout.points[end];
                      const unitA = units[start];
                      const unitB = units[end];
                      if (!a || !b || !unitA || !unitB) return null;
                      const lit =
                        isLit(stars.get(unitA.unitId)) &&
                        isLit(stars.get(unitB.unitId));
                      const startsAtNewest = unitA.unitId === newestStar;
                      const lightsNewest =
                        lit && (startsAtNewest || unitB.unitId === newestStar);
                      const [from, to] = startsAtNewest ? [b, a] : [a, b];
                      return (
                        <g
                          key={`${String(start)}-${String(end)}`}
                          aria-hidden="true"
                        >
                          <line
                            className={
                              lit ? "sky-edge sky-edge--lit" : "sky-edge"
                            }
                            x1={a[0]}
                            y1={a[1]}
                            x2={b[0]}
                            y2={b[1]}
                          />
                          {lightsNewest && (
                            <line
                              key={newestStar}
                              className="sky-edge-spark"
                              pathLength={1}
                              x1={from[0]}
                              y1={from[1]}
                              x2={to[0]}
                              y2={to[1]}
                            />
                          )}
                        </g>
                      );
                    })}
                    {units.map(({ unitId, title: unitTitle }, index) => {
                      const point = layout.points[index];
                      if (!point) return null;
                      const [x, y] = point;
                      const state = stars.get(unitId) ?? "not-seen";
                      const newest = newestStar === unitId;

                      return (
                        <g
                          className={
                            newest ? "sky-star sky-star--newest" : "sky-star"
                          }
                          key={unitId}
                          transform={`translate(${String(x)} ${String(y)})`}
                        >
                          {newest && isLit(state) && <StarRays state={state} />}
                          <circle
                            className="sky-star__focus-ring"
                            r="12"
                            aria-hidden="true"
                          />
                          <StarMark state={state} />
                          <foreignObject x={-42} y={-22} width={84} height={66}>
                            <Button
                              className={`sky-star__button sky-star__button--${state}`}
                              variant="ghost"
                              aria-label={`${unitTitle}, ${starLabels[state].toLowerCase()}`}
                              aria-haspopup="dialog"
                              onClick={(event) => {
                                openStar(unitId, event.currentTarget);
                              }}
                            >
                              <span>{unitTitle}</span>
                            </Button>
                          </foreignObject>
                        </g>
                      );
                    })}
                  </g>
                );
              },
            )}
          </svg>
        </div>

        {selected && (
          <StarSheet
            key={selected.unitId}
            title={selected.title}
            state={stars.get(selected.unitId) ?? "not-seen"}
            moments={moments}
            retry={selectedFocus?.retry}
            followUp={selectedFocus ? followUp : undefined}
            onClose={() => {
              setSelectedId(null);
            }}
            onLook={(source) => {
              setSelectedId(null);
              onLook(source);
            }}
          />
        )}
      </div>
    </section>
  );
}
