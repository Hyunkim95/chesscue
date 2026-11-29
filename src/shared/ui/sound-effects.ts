import capture from "../../assets/sounds/capture.ogg?no-inline";
import constellationComplete from "../../assets/sounds/constellation-complete.ogg";
import momentComplete from "../../assets/sounds/moment-complete.ogg";
import move from "../../assets/sounds/move.ogg?no-inline";
import rookReveal from "../../assets/sounds/rook-reveal.ogg";
import skyArrival from "../../assets/sounds/sky-arrival.ogg";
import starShines from "../../assets/sounds/star-shines.ogg";

const clips = {
  capture,
  constellationComplete,
  momentComplete,
  move,
  rookReveal,
  skyArrival,
  starShines,
};
const preferenceKey = "chesscue-sound-effects";
let preferenceForVisit: boolean | undefined;
let player: HTMLAudioElement | undefined;

export function soundEffectsEnabled(): boolean {
  if (preferenceForVisit !== undefined) return preferenceForVisit;
  try {
    return localStorage.getItem(preferenceKey) === "on";
  } catch {
    return false;
  }
}

export function setSoundEffectsEnabled(enabled: boolean) {
  try {
    localStorage.setItem(preferenceKey, enabled ? "on" : "off");
    preferenceForVisit = undefined;
  } catch {
    preferenceForVisit = enabled;
  }
  if (!enabled) player?.pause();
}

export function playSound(cue: keyof typeof clips) {
  if (!soundEffectsEnabled() || document.hidden) return;

  // One short clip at a time. Playback policy or unavailable audio should
  // never interrupt the action that prompted the sound.
  player ??= new Audio();
  player.volume = 0.6;
  player.src = clips[cue];
  void player.play().catch(() => undefined);
}

export function playMoveSound(san: string | undefined) {
  if (san !== undefined) playSound(san.includes("x") ? "capture" : "move");
}
