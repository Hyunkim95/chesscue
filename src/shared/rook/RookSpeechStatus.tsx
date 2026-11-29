import { LoadingText } from "../loading/LoadingState";
import type { useRookSpeech } from "./use-rook-speech";
import "./rook.css";

export function RookSpeechStatus({
  voice,
  onOnline,
  downloadLabel = "Download speech",
}: {
  voice: ReturnType<typeof useRookSpeech>;
  onOnline?: () => void;
  downloadLabel?: string;
}) {
  const state = voice.state;
  if (state.status === "idle" || state.status === "silent") return null;

  return (
    <div className="rook-speech-status" data-state={state.status}>
      <div className="rook-speech-status__readout" role="status">
        {state.status === "permission" ? (
          "Allow microphone access in Chrome to talk to Rook."
        ) : state.status === "ready" ? (
          "Offline speech is ready. Tap the mic to talk."
        ) : state.status === "setup" ? (
          state.download && navigator.onLine ? (
            "Download the speech pack to use the mic offline."
          ) : (
            "Offline speech is unavailable."
          )
        ) : state.status === "error" ? (
          state.message
        ) : state.status === "listening" ? (
          <span className="rook-speech-status__listening">
            <span
              className="rook-speech-status__level"
              role="meter"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={voice.inputLevel}
              aria-valuetext={voice.inputLevel > 0 ? "Sound detected" : "Quiet"}
            >
              {[1, 2, 3, 4, 5].map((level) => (
                <i key={level} data-active={level <= voice.inputLevel} />
              ))}
            </span>
            Listening…
          </span>
        ) : state.status === "heard" ? (
          "Heard"
        ) : (
          <LoadingText>
            {state.status === "installing"
              ? "Downloading offline speech…"
              : state.status === "starting"
                ? "Opening microphone…"
                : "Finishing speech…"}
          </LoadingText>
        )}
        {(state.status === "listening" ||
          state.status === "finishing" ||
          state.status === "heard") &&
          state.text && (
            <span className="rook-speech-status__transcript">
              “{state.text}”
            </span>
          )}
      </div>
      {state.status === "permission" && (
        <a href="?microphone=1" target="_blank" rel="noopener noreferrer">
          Allow microphone
        </a>
      )}
      {state.status === "setup" && navigator.onLine && (
        <>
          {state.download && (
            <button
              type="button"
              onClick={() => {
                void voice.start("install");
              }}
            >
              {downloadLabel}
            </button>
          )}
        </>
      )}
      {navigator.onLine &&
        (state.status === "setup" ||
          (state.status === "error" && state.onlineRetry)) && (
          <>
            <button
              type="button"
              onClick={() => {
                onOnline?.();
                void voice.start("online");
              }}
            >
              Use online speech
            </button>
            <small>Online speech uses your browser’s speech service.</small>
          </>
        )}
      {["starting", "installing", "finishing", "listening"].includes(
        state.status,
      ) && (
        <button type="button" onClick={voice.cancel}>
          Cancel
        </button>
      )}
    </div>
  );
}
