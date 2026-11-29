import { useState } from "react";
import {
  readPracticeGoal,
  todayPracticePlaybook,
} from "../domain/session/practice-goal";
import { AskBar } from "../shared/rook/AskBar";
import { RookBubble } from "../shared/rook/RookBubble";
import { RookSpeechStatus } from "../shared/rook/RookSpeechStatus";
import { useRookSpeech } from "../shared/rook/use-rook-speech";
import { Pill } from "../shared/ui/primitives";

type Destination =
  | "today"
  | "play-mode"
  | "review-home"
  | "profile"
  | "import"
  | "sky";

export function RookGuide({
  navigate,
}: {
  readonly navigate: (destination: Destination) => void;
}) {
  const [reply, setReply] = useState("Where would you like to go?");
  function ask(text: string) {
    if (/^(?:open |go to |back to )?today[.!]?$/i.test(text.trim())) {
      navigate("today");
      return;
    }
    const goal = readPracticeGoal(text);
    if (goal === undefined) {
      setReply("Say Today, Play, Games, Sky, or Profile.");
      return;
    }
    const { action } = todayPracticePlaybook.actions[goal];
    if (action.kind !== "navigate") {
      navigate("today");
      return;
    }
    const { destination } = action;
    navigate(
      destination === "play"
        ? "play-mode"
        : destination === "games"
          ? "review-home"
          : destination,
    );
  }
  const voice = useRookSpeech(ask);
  const listening = voice.state.status === "listening";
  return (
    <>
      <RookBubble tone="muted">{reply}</RookBubble>
      <div className="ui-chip-row">
        <Pill
          onClick={() => {
            navigate("today");
          }}
        >
          Today
        </Pill>
        <Pill
          onClick={() => {
            navigate("play-mode");
          }}
        >
          Play
        </Pill>
        <Pill
          onClick={() => {
            navigate("review-home");
          }}
        >
          Games
        </Pill>
      </div>
      <RookSpeechStatus voice={voice} />
      <AskBar
        mode="offline"
        placeholder="Tell Rook where to go…"
        onAsk={(text) => {
          voice.cancel();
          ask(text);
        }}
        onMic={() => {
          if (listening) voice.stop();
          else void voice.start();
        }}
        listening={listening}
      />
    </>
  );
}
