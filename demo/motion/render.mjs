// Renders the motion kit to video, frame by frame, so every export is
// identical. Needs ffmpeg on the PATH.
//
//   node demo/motion/render.mjs                      every asset at 60 fps
//   node demo/motion/render.mjs observatory-swipe    one asset
//   CHROMIUM_PATH=/path/to/chrome node demo/motion/render.mjs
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
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.env.MOTION_OUT ?? join(here, "out"));
const fps = Number(process.env.MOTION_FPS ?? "60");
const workers = 3;

const browser = await chromium.launch(
  process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
);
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
const wanted = process.argv.slice(2);
const ids = Object.keys(assets).filter(
  (id) => wanted.length === 0 || wanted.includes(id),
);

mkdirSync(out, { recursive: true });
for (const id of ids) {
  const { duration, alpha } = assets[id];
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
    join(out, `${id}.mp4`),
  ]);
  if (alpha) {
    ffmpeg([
      "-filter_complex",
      over("black"),
      ...h264,
      join(out, `${id}-black.mp4`),
    ]);
    ffmpeg([
      "-vf",
      "alphaextract,format=yuv420p",
      ...h264,
      join(out, `${id}-matte.mp4`),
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
      join(out, `${id}.mov`),
    ]);
  rmSync(dir, { recursive: true, force: true });
  console.log(`${id}: ${String(frames)} frames`);
}
await browser.close();
