import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useRookSpeech } from "./use-rook-speech";

it("only submits final hands-free speech and reports silence as retryable", async () => {
  let hear: (text: string, final: boolean) => void = () => undefined;
  let end: () => void = () => undefined;
  class Recognition {
    processLocally = true;
    onstart?: () => void;
    onend?: () => void;
    onresult?: (event: {
      results: { 0: { transcript: string }; isFinal: boolean }[];
    }) => void;

    start() {
      hear = (transcript, isFinal) => {
        this.onresult?.({ results: [{ 0: { transcript }, isFinal }] });
      };
      end = () => {
        this.onend?.();
      };
      this.onstart?.();
    }

    stop() {
      this.onend?.();
    }

    abort() {
      this.onend?.();
    }
  }

  vi.stubGlobal("SpeechRecognition", Recognition);
  const submit = vi.fn();
  const { result, unmount } = renderHook(() =>
    useRookSpeech(submit, { handsFree: true }),
  );
  try {
    await act(() => result.current.start());
    act(() => {
      hear("Move", false);
      end();
    });
    expect(result.current.state.status).toBe("silent");
    expect(submit).not.toHaveBeenCalled();

    await act(() => result.current.start());
    act(() => {
      hear("Move", true);
    });
    expect(result.current.state).toEqual({ status: "heard", text: "Move" });
    expect(submit).toHaveBeenCalledExactlyOnceWith("Move");
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it("reports microphone activity and the transcript during dictation", async () => {
  let begin: () => void = () => undefined;
  let sound: () => void = () => undefined;
  let quiet: () => void = () => undefined;
  let partial: () => void = () => undefined;
  class Recognition {
    processLocally = true;
    onstart?: () => void;
    onsoundstart?: () => void;
    onsoundend?: () => void;
    onresult?: (event: {
      results: { 0: { transcript: string }; isFinal: boolean }[];
    }) => void;

    start() {
      begin = () => {
        this.onstart?.();
      };
      sound = () => {
        this.onsoundstart?.();
      };
      quiet = () => {
        this.onsoundend?.();
      };
      partial = () => {
        this.onresult?.({
          results: [
            { 0: { transcript: "I want to practice" }, isFinal: false },
          ],
        });
      };
    }

    abort() {
      this.onsoundend?.();
    }
  }

  vi.stubGlobal("SpeechRecognition", Recognition);
  const { result, unmount } = renderHook(() => useRookSpeech(vi.fn()));
  try {
    await act(() => result.current.start());
    expect(result.current.state.status).toBe("starting");
    act(begin);
    expect(result.current.state.status).toBe("listening");
    expect(result.current.inputLevel).toBe(0);
    act(sound);
    expect(result.current.inputLevel).toBeGreaterThan(0);
    act(partial);
    expect(result.current.state).toEqual({
      status: "listening",
      text: "I want to practice",
    });
    act(quiet);
    expect(result.current.inputLevel).toBe(0);
    act(() => {
      result.current.cancel();
    });
    expect(result.current.state.status).toBe("idle");
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it("meters the live microphone track and releases it when cancelled", async () => {
  const stop = vi.fn();
  const track = { readyState: "live", stop };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const close = vi.fn(() => Promise.resolve());
  class AudioInput {
    state = "running";
    createAnalyser() {
      return {
        fftSize: 256,
        getFloatTimeDomainData: (samples: Float32Array) => {
          samples.fill(0.2);
        },
      };
    }
    createMediaStreamSource() {
      return { connect: vi.fn() };
    }
    resume() {
      return Promise.resolve();
    }
    close = close;
  }
  class Recognition {
    processLocally = true;
    onaudiostart?: () => void;
    onend?: () => void;
    start(activeTrack: typeof track) {
      expect(activeTrack).toBe(track);
      this.onaudiostart?.();
    }
    abort() {
      this.onend?.();
    }
  }

  vi.useFakeTimers();
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: vi.fn(() => Promise.resolve(stream)) },
  });
  vi.stubGlobal("AudioContext", AudioInput);
  vi.stubGlobal("SpeechRecognition", Recognition);
  const { result, unmount } = renderHook(() =>
    useRookSpeech(vi.fn(), { useMicrophoneTrack: true }),
  );
  try {
    await act(() => result.current.start());
    expect(result.current.state.status).toBe("listening");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current.inputLevel).toBeGreaterThan(0);
    act(() => {
      result.current.cancel();
    });
    expect(result.current.inputLevel).toBe(0);
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
