import type { Move } from "chess.js";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";

import type {
  MoveReader,
  SpokenMoveReading,
} from "../../application/blindfold/read-spoken-move";
import type { RecordedMove } from "../../domain/game/types";
import { RookBubble, RookSays } from "../../shared/rook/RookBubble";
import { RookCharacter } from "../../shared/rook/RookCharacter";
import { RookSpeechStatus } from "../../shared/rook/RookSpeechStatus";
import { useRookNarration } from "../../shared/rook/use-rook-narration";
import { useRookSpeech } from "../../shared/rook/use-rook-speech";
import { Button, Pill } from "../../shared/ui/primitives";
import { ChessBoard } from "../board/ChessBoard";
import "./blindfold.css";

const PEEK_MS = 3_000;

const READER_LABEL: Readonly<Record<MoveReader, string>> = {
  code: "Read by ChessCue",
  "Gemini Nano": "Read by Gemini Nano on this device",
  "Gemini Flash": "Read by Gemini Flash in the cloud",
};
const READER_COUNT: Readonly<Record<MoveReader, string>> = {
  code: "by ChessCue",
  "Gemini Nano": "by Gemini Nano on this device",
  "Gemini Flash": "by Gemini Flash in the cloud",
};

type Said =
  | { readonly kind: "idle" }
  | { readonly kind: "reading"; readonly text: string }
  | { readonly kind: "played"; readonly san: string; readonly by: MoveReader }
  | { readonly kind: "choose"; readonly moves: readonly Move[] }
  | {
      readonly kind: "confirm";
      readonly move: Move;
      readonly by: Exclude<MoveReader, "code">;
    }
  | { readonly kind: "unread"; readonly text: string };

// Blindfold play (owner decision, 28 November 2026): the board stays covered,
// the player says or types each move, and Rook says the CPU's reply aloud.
// Code reads plain moves; words code cannot read go to Firebase AI Logic's
// hybrid reader, Gemini Nano on the device first. The game is unrated.
export function BlindfoldPanel({
  fen,
  moves,
  canMove,
  finished,
  status,
  read,
  onPlay,
  onSeeGame,
}: {
  readonly fen: string;
  readonly moves: readonly RecordedMove[];
  readonly canMove: boolean;
  readonly finished: boolean;
  readonly status: string;
  readonly read: (
    text: string,
    fen: string,
    signal: AbortSignal,
  ) => Promise<SpokenMoveReading>;
  readonly onPlay: (move: Move) => Promise<void>;
  readonly onSeeGame?: (() => void) | undefined;
}) {
  const [said, setSaid] = useState<Said>({ kind: "idle" });
  const [draft, setDraft] = useState("");
  const [peeking, setPeeking] = useState(false);
  const [peeks, setPeeks] = useState(0);
  const [readers, setReaders] = useState<readonly MoveReader[]>([]);
  const reading = useRef<AbortController | null>(null);
  const { readAloud, cancel: stopReading } = useRookNarration();
  const voice = useRookSpeech((text) => {
    void submit(text);
  });

  // Rook says each CPU reply aloud, once.
  const lastMove = moves.at(-1);
  const cpuMove = lastMove && lastMove.ply % 2 === 0 ? lastMove : undefined;
  useEffect(() => {
    if (cpuMove) readAloud(`I play ${cpuMove.san}.`);
  }, [cpuMove, readAloud]);
  useEffect(
    () => () => {
      reading.current?.abort();
      stopReading();
    },
    [stopReading],
  );
  useEffect(() => {
    if (!peeking) return;
    const timer = window.setTimeout(() => {
      setPeeking(false);
    }, PEEK_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [peeking]);

  async function play(move: Move, by: MoveReader) {
    setSaid({ kind: "played", san: move.san, by });
    setReaders((current) => [...current, by]);
    await onPlay(move);
  }

  async function submit(text: string) {
    const words = text.trim();
    if (!words || !canMove) return;
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setDraft("");
    setSaid({ kind: "reading", text: words });
    const result = await read(words, fen, controller.signal);
    if (controller.signal.aborted) return;
    if (result.kind === "move") {
      if (result.by === "code") await play(result.move, result.by);
      else setSaid({ kind: "confirm", move: result.move, by: result.by });
    } else if (result.kind === "choose")
      setSaid({ kind: "choose", moves: result.moves });
    else setSaid({ kind: "unread", text: words });
  }

  const rookSays = (() => {
    if (finished) return status;
    switch (said.kind) {
      case "reading":
        return `“${said.text}”…`;
      case "confirm":
        return `I heard ${said.move.san}. Play it?`;
      case "choose":
        return `Which one: ${said.moves.map(({ san }) => san).join(" or ")}?`;
      case "unread":
        return `I couldn't read “${said.text}” as a move. Try “knight to f3” or “e4”.`;
      case "played":
        return cpuMove && moves.at(-2)?.san === said.san
          ? `You played ${said.san}. I play ${cpuMove.san}.`
          : `You played ${said.san}.`;
      case "idle":
        return cpuMove
          ? `I play ${cpuMove.san}. Your move.`
          : "Say your first move, like “e4” or “knight to f3”.";
    }
  })();

  const counts = readers.reduce<Partial<Record<MoveReader, number>>>(
    (total, by) => ({ ...total, [by]: (total[by] ?? 0) + 1 }),
    {},
  );
  const byModel = (["code", "Gemini Nano", "Gemini Flash"] as const)
    .flatMap((by) => {
      const count = counts[by];
      return count ? [`${String(count)} ${READER_COUNT[by]}`] : [];
    })
    .join(", ");

  return (
    <div className="blindfold" aria-label="Blindfold game">
      {finished || peeking ? (
        <ChessBoard
          className="play-board"
          fen={fen}
          label={finished ? "The board, revealed" : "Peek at the board"}
          disabled
        />
      ) : (
        <div className="blindfold__cloth" role="img" aria-label="Board hidden">
          <span aria-hidden="true">♞</span>
          <p>Board hidden</p>
          {lastMove && (
            <p className="blindfold__last">
              Last move{" "}
              <strong>
                {lastMove.ply % 2 === 0 ? "Rook" : "You"} · {lastMove.san}
              </strong>
            </p>
          )}
        </div>
      )}

      <RookSays>
        <RookCharacter
          mood={
            said.kind === "unread"
              ? "hmm"
              : said.kind === "reading"
                ? "think"
                : "idle"
          }
        />
        <RookBubble
          tone={said.kind === "reading" ? "muted" : "default"}
          understood={
            (said.kind === "played" || said.kind === "confirm") && !finished
              ? READER_LABEL[said.by]
              : undefined
          }
        >
          {rookSays}
        </RookBubble>
      </RookSays>

      {said.kind === "confirm" && !finished && (
        <div className="blindfold__choices">
          <Pill
            disabled={!canMove || said.move.before !== fen}
            onClick={() => {
              void play(said.move, said.by);
            }}
          >
            Play {said.move.san}
          </Pill>
        </div>
      )}

      {said.kind === "choose" && !finished && (
        <div
          className="blindfold__choices"
          role="group"
          aria-label="Which move"
        >
          {said.moves.map((move) => (
            <Pill
              key={move.lan}
              disabled={!canMove}
              onClick={() => {
                void play(move, "code");
              }}
            >
              {move.san}
            </Pill>
          ))}
        </div>
      )}

      {finished ? (
        <>
          <p className="blindfold__summary">
            Blindfold game over · {peeks} {peeks === 1 ? "peek" : "peeks"}
            {byModel ? ` · Moves read ${byModel}` : ""}
          </p>
          {onSeeGame && (
            <Button wide onClick={onSeeGame}>
              See the game
            </Button>
          )}
        </>
      ) : (
        <>
          <form
            className="blindfold__say"
            onSubmit={(event: SyntheticEvent<HTMLFormElement>) => {
              event.preventDefault();
              void submit(draft);
            }}
          >
            <label className="ui-visually-hidden" htmlFor="blindfold-move">
              Your move
            </label>
            <input
              id="blindfold-move"
              className="blindfold__input"
              value={draft}
              placeholder="Say or type a move"
              autoComplete="off"
              disabled={!canMove}
              onChange={(event) => {
                setDraft(event.currentTarget.value);
              }}
            />
            <Button type="submit" disabled={!canMove || !draft.trim()}>
              Play move
            </Button>
          </form>
          <div className="rook-speech-dock">
            <RookSpeechStatus voice={voice} />
            <div className="blindfold__actions">
              <Pill
                aria-pressed={voice.state.status === "listening"}
                disabled={!canMove}
                onClick={() => {
                  stopReading();
                  if (voice.state.status === "listening") voice.stop();
                  else void voice.start();
                }}
              >
                {voice.state.status === "listening" ? "Done speaking" : "Speak"}
              </Pill>
              <Pill
                disabled={peeking}
                onClick={() => {
                  setPeeks((count) => count + 1);
                  setPeeking(true);
                }}
              >
                {peeking ? "Peeking…" : "Peek 3 s"}
              </Pill>
              <span className="blindfold__count">
                {peeks} {peeks === 1 ? "peek" : "peeks"}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
