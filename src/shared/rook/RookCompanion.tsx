import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { RookMood } from "./RookCharacter";
import { RookLauncher } from "./RookLauncher";
import {
  CompanionContext,
  useRookCompanion,
  type RookSurface,
} from "./rook-companion-state";
import "./rook-companion.css";

export function RookCompanion({
  scene,
  needsCoach,
  avoidPrimaryAction = false,
  fallback,
  children,
}: {
  readonly scene: string;
  readonly needsCoach: boolean;
  readonly avoidPrimaryAction?: boolean;
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}) {
  const [visit, setVisit] = useState<{ scene: string; open?: boolean }>({
    scene,
  });
  const [surface, setSurface] = useState<RookSurface>();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const current = surface?.scene === scene ? surface : undefined;
  const visible = !needsCoach || current !== undefined;
  const requested = visit.scene === scene ? visit.open : undefined;
  const open = visible && (requested ?? current?.defaultOpen ?? false);
  const focusOnOpen = requested === true;
  if (visit.scene !== scene) setVisit({ scene });

  const close = useCallback(() => {
    setVisit({ scene, open: false });
    trigger.current?.focus({ preventScroll: true });
  }, [scene]);
  const value = useMemo(
    () => ({ scene, dialogId, open, focusOnOpen, setSurface, close }),
    [scene, dialogId, open, focusOnOpen, close],
  );

  return (
    <CompanionContext.Provider value={value}>
      {children}
      <RookLauncher
        mascot
        avoidPrimaryAction={avoidPrimaryAction}
        scene={scene}
        available={visible}
        mood={current?.mood ?? "idle"}
        speech={current?.prompt}
        unread={current?.unread ?? false}
        buttonRef={trigger}
        label="Talk to Rook"
        controls={dialogId}
        storageKey="chesscue-today-rook-position"
        open={open}
        onToggle={() => {
          if (open) close();
          else setVisit({ scene, open: true });
        }}
      />
      {open && current === undefined && (
        <CompanionDialog
          id={dialogId}
          open
          focusOnOpen
          floating
          onClose={close}
        >
          {fallback}
        </CompanionDialog>
      )}
    </CompanionContext.Provider>
  );
}

export function RookCompanionPanel({
  mood = "idle",
  prompt,
  unread = false,
  defaultOpen = false,
  keepMounted = true,
  floating = false,
  onOpen,
  onClose,
  children,
}: {
  readonly mood?: RookMood;
  readonly prompt?: string | undefined;
  readonly unread?: boolean;
  readonly defaultOpen?: boolean;
  readonly keepMounted?: boolean;
  readonly floating?: boolean;
  readonly onOpen?: (() => void) | undefined;
  readonly onClose?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const companion = useRookCompanion();
  const { open, scene, setSurface } = companion ?? {};
  const id = useId();
  const previouslyOpen = useRef(false);

  useLayoutEffect(() => {
    if (!setSurface || scene === undefined) return;
    setSurface({ scene, id, mood, prompt, unread, defaultOpen });
    return () => {
      setSurface((current) => (current?.id === id ? undefined : current));
    };
  }, [defaultOpen, id, mood, prompt, scene, setSurface, unread]);

  useLayoutEffect(() => {
    if (!companion || previouslyOpen.current === open) return;
    previouslyOpen.current = open === true;
    if (open) onOpen?.();
    else onClose?.();
  });

  if (!companion) return <>{children}</>;
  if (!keepMounted && !companion.open) return null;
  return (
    <CompanionDialog
      id={companion.dialogId}
      open={companion.open}
      focusOnOpen={companion.focusOnOpen}
      floating={floating}
      onClose={companion.close}
    >
      {children}
    </CompanionDialog>
  );
}

function CompanionDialog({
  id,
  open,
  focusOnOpen,
  floating,
  onClose,
  children,
}: {
  readonly id: string;
  readonly open: boolean;
  readonly focusOnOpen: boolean;
  readonly floating: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const dialog = panel.current;
    if (!dialog) return;
    if (focusOnOpen) {
      const field = dialog.querySelector<HTMLInputElement>(
        'input:not([type="checkbox"]):enabled, textarea:enabled',
      );
      (field ?? dialog).focus({ preventScroll: floating });
    }
    if (floating || typeof ResizeObserver === "undefined") return;

    // The input meter expands above the composer when the microphone starts.
    // Keep its stop control reachable without scrolling the board on each word.
    const controls = dialog.querySelector(".ask-bar, .rook-chat__composer");
    if (!controls) return;
    const observer = new ResizeObserver(() => {
      if (!dialog.querySelector(".rook-speech-status")) return;
      if (controls.getBoundingClientRect().bottom > window.innerHeight) {
        controls.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    });
    observer.observe(dialog);
    return () => {
      observer.disconnect();
    };
  }, [floating, focusOnOpen, open]);

  const dialog = (
    <section
      ref={panel}
      id={id}
      className={`rook-companion-panel${floating ? " rook-companion-panel--floating" : ""}`}
      role="dialog"
      aria-label="Talk to Rook"
      hidden={!open}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="rook-companion-panel__header">
        <h2>Talk to Rook</h2>
        <button type="button" aria-label="Close Rook" onClick={onClose}>
          ✕
        </button>
      </header>
      {children}
    </section>
  );
  return floating ? createPortal(dialog, document.body) : dialog;
}
