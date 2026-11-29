import { spawnSync } from "node:child_process";
import { linkSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { URL } from "node:url";

const sampleRate = 48_000;
const clipName = /^[a-z0-9-]+\.(wav|mp3|ogg|m4a)$/i;
const [
  clipsDir,
  output,
  cueSheet = new URL("./sfx-cues.json", import.meta.url),
] = process.argv.slice(2);

function render() {
  if (!clipsDir || !output || !output.toLowerCase().endsWith(".wav")) {
    throw new Error(
      "Usage: node demo/motion/render-sfx.mjs <clips-dir> <output.wav> [cue-sheet.json]",
    );
  }

  const sheet = JSON.parse(readFileSync(cueSheet, "utf8"));
  if (
    !Number.isSafeInteger(sheet?.fps) ||
    sheet.fps <= 0 ||
    sampleRate % sheet.fps !== 0 ||
    !Number.isSafeInteger(sheet.durationFrames) ||
    sheet.durationFrames <= 0 ||
    !Array.isArray(sheet.cues) ||
    sheet.cues.length === 0
  ) {
    throw new Error("Expected a valid frame rate, duration and cue list.");
  }

  const samplesPerFrame = sampleRate / sheet.fps;
  const totalSamples = samplesPerFrame * sheet.durationFrames;
  const inputs = [];
  const filters = [];
  const streams = [];
  const missing = new Set();

  for (const [index, cue] of sheet.cues.entries()) {
    if (
      !Number.isSafeInteger(cue?.frame) ||
      cue.frame < 0 ||
      cue.frame >= sheet.durationFrames ||
      typeof cue.clip !== "string" ||
      !clipName.test(cue.clip) ||
      !Number.isFinite(cue.gainDb) ||
      cue.gainDb > 0 ||
      typeof cue.event !== "string" ||
      !cue.event.trim()
    ) {
      throw new Error(`Invalid sound cue at index ${index}.`);
    }

    const path = resolve(clipsDir, cue.clip);
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) {
      missing.add(cue.clip);
    }
    const delay = cue.frame * samplesPerFrame;
    const stream = `[cue${index}]`;
    inputs.push("-i", path);
    filters.push(
      `[${index}:a:0]aresample=${sampleRate},aformat=channel_layouts=stereo,` +
        `volume=${cue.gainDb}dB,adelay=${delay}S:all=1${stream}`,
    );
    streams.push(stream);
  }

  if (missing.size > 0) {
    throw new Error(
      `Missing sound clips in ${clipsDir}: ${[...missing].join(", ")}`,
    );
  }

  filters.push(
    `${streams.join("")}amix=inputs=${streams.length}:normalize=0,` +
      `alimiter=limit=0.89:level=false:latency=true,` +
      `apad=whole_len=${totalSamples},atrim=end_sample=${totalSamples}[sfx]`,
  );
  const destination = resolve(output);
  const renderDir = mkdtempSync(join(dirname(destination), ".chesscue-sfx-"));
  const rendered = join(renderDir, "effects.wav");
  try {
    const result = spawnSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        ...inputs,
        "-filter_complex",
        filters.join(";"),
        "-map",
        "[sfx]",
        "-c:a",
        "pcm_s24le",
        rendered,
      ],
      { stdio: "inherit" },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error("FFmpeg could not render the effects stem.");
    }
    // A complete render becomes visible at once and cannot replace an existing stem.
    linkSync(rendered, destination);
  } finally {
    rmSync(renderDir, { recursive: true, force: true });
  }

  console.log(`Rendered ${sheet.cues.length} sound cues to ${output}.`);
}

try {
  render();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
