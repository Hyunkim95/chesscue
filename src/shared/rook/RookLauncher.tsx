import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

import { RookCharacter, type RookMood } from "./RookCharacter";
import { useMediaQuery } from "../ui/use-media-query";
import "./rook-launcher.css";

interface Position {
  readonly x: number;
  readonly y: number;
}

const INSET = 12;
const WIDTH = 90;
const HEIGHT = 44;
const COMPANION_HEIGHT = 60;
const CHAT_GAP = 6;
const corner: Position = { x: 1, y: 1 };
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const directions: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-16, 0],
  ArrowRight: [16, 0],
  ArrowUp: [0, -16],
  ArrowDown: [0, 16],
};

function readPosition(key: string): Position {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      typeof value === "object" &&
      value !== null &&
      "x" in value &&
      "y" in value &&
      typeof value.x === "number" &&
      Number.isFinite(value.x) &&
      typeof value.y === "number" &&
      Number.isFinite(value.y)
    )
      return { x: clamp(value.x), y: clamp(value.y) };
  } catch {
    /* Rook still appears in the default corner. */
  }
  return corner;
}

export function RookLauncher({
  buttonRef,
  open,
  unread,
  speech,
  storageKey,
  onToggle,
  mascot = false,
  avoidPrimaryAction = false,
  hideWhileOpen = false,
  scene,
  available = true,
  mood = "idle",
  label = "Rook",
  controls = "active-rook-chat",
}: {
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  readonly open: boolean;
  readonly unread?: boolean;
  readonly speech?: string | undefined;
  readonly storageKey: string;
  readonly onToggle: () => void;
  readonly mascot?: boolean;
  readonly avoidPrimaryAction?: boolean;
  readonly hideWhileOpen?: boolean;
  readonly scene?: string;
  readonly available?: boolean;
  readonly mood?: RookMood;
  readonly label?: string;
  readonly controls?: string;
}) {
  const [position, setPosition] = useState(() => readPosition(storageKey));
  const current = useRef(position);
  const hint = useId();
  const figure = useRef<HTMLDivElement>(null);
  const previousScene = useRef(scene);
  const narrow = useMediaQuery("(max-width: 719px)");
  const width = mascot ? 60 : WIDTH;
  const height = mascot
    ? scene === undefined
      ? 86
      : COMPANION_HEIGHT
    : HEIGHT;
  const hidden = hideWhileOpen && open;
  const [nav, setNav] = useState({ left: 0, bottom: 0 });
  useLayoutEffect(() => {
    if (!mascot) return;
    const actor = figure.current?.querySelector<HTMLElement>(".rook-character");
    const origin = actor?.getBoundingClientRect();
    const changed = previousScene.current !== scene;
    if (available) previousScene.current = scene;
    const panel =
      scene !== undefined && open ? document.getElementById(controls) : null;
    const clearTodayAction = avoidPrimaryAction && narrow;
    const sync = () => {
      const box = document
        .querySelector(".tab-bar, .panel-tabs:not(.panel-tabs--header)")
        ?.getBoundingClientRect();
      const rail = box !== undefined && box.height > window.innerHeight / 2;
      const left = rail ? box.right : 0;
      const navBottom =
        !rail && box ? Math.max(0, window.innerHeight - box.top) : 0;
      const position = current.current;
      const x =
        INSET +
        left +
        position.x * Math.max(0, window.innerWidth - left - width - 2 * INSET);
      const y =
        INSET +
        position.y *
          Math.max(0, window.innerHeight - navBottom - height - 2 * INSET);
      const playAction = clearTodayAction
        ? document.querySelector("[data-rook-clear]")
        : null;
      const bottom = [panel, playAction].reduce((inset, element) => {
        const bounds = element?.getBoundingClientRect();
        const overlaps =
          bounds &&
          bounds.top >= height + 2 * INSET &&
          x < bounds.right &&
          x + width > bounds.left &&
          y < bounds.bottom &&
          y + height > bounds.top;
        const gap = element === panel ? CHAT_GAP : INSET;
        return overlaps
          ? Math.max(inset, window.innerHeight - bounds.top - (INSET - gap))
          : inset;
      }, navBottom);
      setNav((current) =>
        current.left === left && current.bottom === bottom
          ? current
          : { left, bottom },
      );
    };
    sync();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(sync);
    const main = document.querySelector("main");
    if (main) observer?.observe(main);
    if (panel) observer?.observe(panel);
    let flight: Animation | undefined;
    const frame =
      changed && scene !== undefined && available && actor && origin
        ? requestAnimationFrame(() => {
            if (
              typeof window.matchMedia === "function" &&
              window.matchMedia("(prefers-reduced-motion: reduce)").matches
            )
              return;
            if (typeof actor.animate !== "function") return;
            const at = actor.getBoundingClientRect();
            const x = origin.width ? origin.left - at.left : 0;
            const y = origin.height ? origin.top - at.top : 0;
            flight = actor.animate(
              [
                { translate: `${String(x)}px ${String(y)}px` },
                {
                  translate: `${String(x / 2 - 8)}px ${String(y / 2 - 18)}px`,
                  offset: 0.52,
                },
                { translate: "0 0" },
              ],
              { duration: 380, easing: "ease-out" },
            );
          })
        : undefined;
    window.addEventListener("resize", sync);
    if (panel || clearTodayAction)
      window.addEventListener("scroll", sync, { capture: true, passive: true });
    return () => {
      window.removeEventListener("resize", sync);
      if (panel || clearTodayAction)
        window.removeEventListener("scroll", sync, true);
      observer?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      flight?.cancel();
    };
  }, [
    available,
    avoidPrimaryAction,
    controls,
    height,
    mascot,
    narrow,
    open,
    scene,
    width,
  ]);
  const drag = useRef<{
    pointer: number;
    startX: number;
    startY: number;
    from: Position;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  function move(from: Position, x: number, y: number) {
    const tabsHeight = mascot
      ? nav.bottom
      : (document
          .querySelector(".panel-tabs:not(.panel-tabs--header)")
          ?.getBoundingClientRect().height ?? 0);
    const next = {
      x: clamp(
        from.x +
          x / Math.max(1, window.innerWidth - width - nav.left - 2 * INSET),
      ),
      y: clamp(
        from.y +
          y / Math.max(1, window.innerHeight - tabsHeight - height - 2 * INSET),
      ),
    };
    current.current = next;
    setPosition(next);
  }

  function remember() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(current.current));
    } catch {
      /* The launcher still moves for this session. */
    }
  }

  function clearLook(button: HTMLButtonElement) {
    delete button.dataset.look;
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    clearLook(event.currentTarget);
    if (drag.current?.pointer !== event.pointerId) return;
    suppressClick.current = drag.current.moved;
    drag.current = null;
    if (suppressClick.current) remember();
  }

  return (
    <>
      <span className="rook-launcher-hint" id={hint}>
        Drag or use the arrow keys to move Rook. Press Enter to open chat.
      </span>
      <div
        ref={figure}
        className={`rook-float${mascot ? " rook-float--mascot" : ""}${scene !== undefined ? " rook-float--companion" : ""}`}
        hidden={!available}
        data-rook-companion={scene !== undefined ? "" : undefined}
        aria-hidden={hidden ? true : undefined}
        data-open={open}
        data-speech-x={position.x >= 0.5 ? "right" : "left"}
        data-speech-y={position.y >= 0.35 ? "above" : "below"}
        style={{
          width,
          height,
          left: `calc(${String(INSET + nav.left)}px + ${String(position.x)} * max(0px, 100% - ${String(width + nav.left + 2 * INSET)}px))`,
          top: `calc(${String(INSET)}px + ${String(position.y)} * max(0px, 100% - ${mascot ? `${String(nav.bottom)}px` : "var(--panel-nav-height, 0px)"} - ${String(height + 2 * INSET)}px))`,
        }}
      >
        {(scene === undefined ? open : !open) && speech && (
          <span
            className="rook-float__speech"
            role={scene === undefined ? undefined : "status"}
            aria-hidden={scene === undefined ? true : undefined}
          >
            {speech}
          </span>
        )}
        <button
          ref={buttonRef}
          className="rook-toggle"
          type="button"
          aria-label={unread ? `${label}, new learning moment` : label}
          aria-expanded={open}
          aria-controls={controls}
          aria-describedby={hint}
          tabIndex={hidden ? -1 : undefined}
          title={mascot ? "Talk to Rook · Drag to move" : "Drag Rook to move"}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            suppressClick.current = false;
            drag.current = {
              pointer: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              from: current.current,
              moved: false,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (mascot) {
              const button = event.currentTarget;
              const box = button.getBoundingClientRect();
              const x = clamp((event.clientX - box.left) / box.width) - 0.5;
              const y = clamp((event.clientY - box.top) / box.height) - 0.5;
              button.style.setProperty("--rook-look-x", `${String(x * 75)}%`);
              button.style.setProperty("--rook-look-y", `${String(y * 55)}%`);
              button.dataset.look = "";
            }
            const active = drag.current;
            if (active?.pointer !== event.pointerId) return;
            const x = event.clientX - active.startX;
            const y = event.clientY - active.startY;
            if (!active.moved && Math.hypot(x, y) < 5) return;
            active.moved = true;
            move(active.from, x, y);
          }}
          onPointerLeave={(event) => {
            clearLook(event.currentTarget);
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onLostPointerCapture={endDrag}
          onKeyDown={(event) => {
            const direction = directions[event.key];
            if (direction === undefined) return;
            event.preventDefault();
            const [x, y] = direction;
            move(current.current, x, y);
            remember();
          }}
          onClick={(event) => {
            if (event.detail === 0 || !suppressClick.current) onToggle();
            suppressClick.current = false;
          }}
        >
          {mascot ? <RookCharacter mood={mood} /> : "Rook"}
          {unread && <span className="rook-toggle__dot" aria-hidden="true" />}
        </button>
      </div>
    </>
  );
}
