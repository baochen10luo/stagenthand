import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(here, "../data/videos.json");
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));

const errors = [];
const ids = new Set();
const excluded = ["血脈裡的江湖：原來我們家就是流氓", "鏽蝕的榮光｜尹爺爺的故事"];

for (const video of data.videos || []) {
  if (!video.id) errors.push(`Missing id: ${video.title}`);
  if (!video.title) errors.push(`Missing title: ${video.id}`);
  if (!video.url?.startsWith("https://www.youtube.com/watch?v=")) errors.push(`Bad URL: ${video.id}`);
  if ("privacyStatus" in video && video.privacyStatus !== "public") errors.push(`Non-public video leaked: ${video.title}`);
  if ("slug" in video) errors.push(`Internal slug leaked: ${video.title}`);
  if (ids.has(video.id)) errors.push(`Duplicate video id: ${video.id}`);
  ids.add(video.id);
  if (video.phase !== "manual-public" && excluded.some((fragment) => video.title.includes(fragment))) {
    errors.push(`Excluded title leaked into public data: ${video.title}`);
  }
  if (/BGM修正版|archive|draft|render/i.test(video.title + video.synopsis)) {
    errors.push(`Internal label leaked into public data: ${video.title}`);
  }
}

if ("source" in data || "excluded" in data) {
  errors.push("Internal build metadata leaked into public data");
}

if (data.count !== data.videos.length) {
  errors.push(`Count mismatch: ${data.count} vs ${data.videos?.length}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(`Checked ${data.videos.length} public videos.`);
