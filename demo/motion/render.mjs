// Renders the motion kit to video, frame by frame, so every export is
// identical. Needs ffmpeg on the PATH.
//
//   node demo/motion/render.mjs                      every asset at 60 fps
//   node demo/motion/render.mjs observatory-swipe    one asset
//   CHROMIUM_PATH=/path/to/chrome node demo/motion/render.mjs
//   node demo/motion/render.mjs --voice rook-line-3.wav
//                    Rook speaking a recorded line: his lanterns and ripples
//                    follow its loudness, and the preview carries the audio.
//
// Writes to demo/motion/out/:
//   <id>.mp4         H.264 over the night background, to preview.
//   <id>-black.mp4   transparent assets over black, for Screen or Add blend.
//   <id>-matte.mp4   transparent assets' alpha as a luma track matte.
//   <id>.mov         ProRes 4444 with alpha (422 HQ when opaque), only with
//                    MOTION_PRORES=1: about 100 MB for every 2 s of the swipe.
import { chromium } from "@playwright/test";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.env.MOTION_OUT ?? join(here, "out"));
const fps = Number(process.env.MOTION_FPS ?? "60");
const workers = 3;

// File access lets the kit draw Rook's picture from the repository and still
// export the canvas.
const browser = await chromium.launch({
  args: ["--allow-file-access-from-files"],
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {}),
});
const url = `${pathToFileURL(join(here, "motion-kit.html")).href}?render`;

async function openPage() {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  await page.goto(url);
  await page.evaluate(() => globalThis.motion.ready);
  return page;
}

const pages = await Promise.all(
  Array.from({ length: workers }, () => openPage()),
);
const assets = await pages[0].evaluate(() => globalThis.motion.assets);
const args = process.argv.slice(2);
const voiceAt = args.indexOf("--voice");
const voiceFile = voiceAt >= 0 ? resolve(args[voiceAt + 1] ?? "") : undefined;
const wanted = voiceFile ? ["rook-voice"] : args;
const ids = Object.keys(assets).filter(
  (id) => wanted.length === 0 || wanted.includes(id),
);
// The line's loudness, one value per frame, scaled so its loud syllables
// reach about 1.
function envelope(file) {
  const rate = 48_000;
  const raw = execFileSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      file,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "f32le",
      "-",
    ],
    { maxBuffer: 1 << 30 },
  );
  const samples = new Float32Array(
    raw.buffer,
    raw.byteOffset,
    Math.floor(raw.length / 4),
  );
  const step = Math.round(rate / fps);
  const rms = [];
  for (let i = 0; i < samples.length; i += step) {
    let sum = 0;
    const end = Math.min(samples.length, i + step);
    for (let k = i; k < end; k++) sum += samples[k] * samples[k];
    rms.push(Math.sqrt(sum / Math.max(1, end - i)));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 1;
  return rms.map((v) => Math.min(1, Math.pow(v / loud, 0.7)));
}
let voiceName;
if (voiceFile) {
  const env = envelope(voiceFile);
  for (const page of pages)
    await page.evaluate((values) => {
      globalThis.motion.setVoice(values, 60);
    }, env);
  Object.assign(
    assets,
    await pages[0].evaluate(() => globalThis.motion.assets),
  );
  voiceName = `rook-voice-${basename(voiceFile, extname(voiceFile))}`;
}

mkdirSync(out, { recursive: true });
for (const id of ids) {
  const { duration, alpha } = assets[id];
  const name = voiceName ?? id;
  const frames = Math.round(duration * fps);
  const dir = join(out, `${id}-frames`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let next = 0;
  await Promise.all(
    pages.map(async (page) => {
      for (let f = next++; f < frames; f = next++) {
        const data = await page.evaluate(
          ([asset, t]) => globalThis.motion.frame(asset, t),
          [id, f / fps],
        );
        writeFileSync(
          join(dir, `${String(f).padStart(5, "0")}.png`),
          Buffer.from(data.slice(data.indexOf(",") + 1), "base64"),
        );
      }
    }),
  );
  const input = ["-y", "-framerate", String(fps), "-i", join(dir, "%05d.png")];
  const quiet = ["-hide_banner", "-loglevel", "error"];
  const h264 = [
    "-c:v",
    "libx264",
    "-crf",
    "18",
    "-preset",
    "medium",
    "-movflags",
    "+faststart",
  ];
  const over = (colour) =>
    `color=c=${colour}:s=1920x1080:r=${String(fps)}[bg];[bg][0:v]overlay=shortest=1,format=yuv420p`;
  const ffmpeg = (args) =>
    execFileSync("ffmpeg", [...quiet, ...input, ...args]);
  ffmpeg([
    "-filter_complex",
    over("0x0a1613"),
    ...h264,
    join(out, `${name}.mp4`),
  ]);
  if (alpha) {
    ffmpeg([
      "-filter_complex",
      over("black"),
      ...h264,
      join(out, `${name}-black.mp4`),
    ]);
    ffmpeg([
      "-vf",
      "alphaextract,format=yuv420p",
      ...h264,
      join(out, `${name}-matte.mp4`),
    ]);
  }
  if (process.env.MOTION_PRORES === "1")
    ffmpeg([
      "-c:v",
      "prores_ks",
      "-profile:v",
      alpha ? "4444" : "3",
      "-pix_fmt",
      alpha ? "yuva444p10le" : "yuv422p10le",
      "-vendor",
      "apl0",
      join(out, `${name}.mov`),
    ]);
  // The line itself, from where Rook starts speaking.
  if (voiceFile) {
    const lead = await pages[0].evaluate(() => globalThis.motion.voiceLead);
    for (const file of [`${name}.mp4`, `${name}-black.mp4`]) {
      const silent = join(out, `silent-${file}`);
      execFileSync("mv", [join(out, file), silent]);
      execFileSync("ffmpeg", [
        ...quiet,
        "-y",
        "-i",
        silent,
        "-itsoffset",
        String(lead),
        "-i",
        voiceFile,
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        join(out, file),
      ]);
      rmSync(silent);
    }
  }
  rmSync(dir, { recursive: true, force: true });
  console.log(`${id}: ${String(frames)} frames`);
}
await browser.close();
