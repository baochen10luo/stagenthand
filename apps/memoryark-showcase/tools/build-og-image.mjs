import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const data = JSON.parse(fs.readFileSync(path.join(appRoot, "data/videos.json"), "utf8"));
const tmp = path.join(appRoot, ".tmp-og");
const output = path.join(appRoot, "og-image.jpg");

function pickVideos(videos) {
  const phase01 = videos.filter((video) => video.phase === "phase01").slice(0, 6);
  const phase02 = videos.filter((video) => video.phase === "phase02").slice(0, 6);
  return Array.from({ length: Math.max(phase01.length, phase02.length) }, (_, index) => (
    [phase01[index], phase02[index]]
  )).flat().filter(Boolean).slice(0, 12);
}

async function download(video, index) {
  for (const url of [video.thumbnailLarge, video.thumbnail]) {
    if (!url) continue;
    const response = await fetch(url);
    if (!response.ok) continue;
    const file = path.join(tmp, `${String(index).padStart(2, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return file;
  }
  throw new Error(`No thumbnail for ${video.title}`);
}

fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

const videos = pickVideos(data.videos || []);
const files = await Promise.all(videos.map(download));
const columns = 6;
const w = 200;
const h = 315;
const filters = files.map((_, index) => (
  `[${index}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1[t${index}]`
));
const layout = files.map((_, index) => `${(index % columns) * w}_${Math.floor(index / columns) * h}`).join("|");
const stack = `${files.map((_, index) => `[t${index}]`).join("")}xstack=inputs=${files.length}:layout=${layout}:fill=white,format=yuvj444p[out]`;
const result = spawnSync("ffmpeg", [
  "-y",
  "-hide_banner",
  "-loglevel",
  "error",
  ...files.flatMap((file) => ["-i", file]),
  "-filter_complex",
  `${filters.join(";")};${stack}`,
  "-map",
  "[out]",
  "-frames:v",
  "1",
  "-q:v",
  "3",
  output,
], { stdio: "inherit" });

fs.rmSync(tmp, { recursive: true, force: true });
if (result.status !== 0) process.exit(result.status);
console.log(`Wrote ${path.relative(appRoot, output)} from ${files.length} thumbnails`);
