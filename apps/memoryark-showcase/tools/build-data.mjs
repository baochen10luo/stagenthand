import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../..");

const youtubeReportPath = path.join(
  repoRoot,
  "outputs/reports/youtube/memoryark-youtube-unlisted-current-20260623.json",
);
const queuePath = path.join(
  repoRoot,
  "outputs/reports/youtube/memoryark-upload-queue-20260626.json",
);
const promoteStatusPath = path.join(
  repoRoot,
  "outputs/reports/youtube/memoryark-youtube-unlisted-promote-status-20260626.json",
);
const outputPath = path.join(repoRoot, "apps/memoryark-showcase/data/videos.json");

const excludedTitleFragments = [
  "血脈裡的江湖：原來我們家就是流氓",
  "鏽蝕的榮光｜尹爺爺的故事",
];

const manualPublicVideos = [
  {
    id: "muGV5bZ3JMc",
    title: "血脈裡的江湖：原來我們家就是流氓｜記憶方舟AI生命光影",
    duration: "113s",
    publishedAt: "2026-06-23",
    synopsis: "這是先前手動流程公開的記憶方舟生命故事版本。",
  },
  {
    id: "kUDeo1FZWLs",
    title: "鏽蝕的榮光｜尹爺爺的故事：一條金項鍊，一段沉默的父愛與尊嚴｜記憶方舟AI生命光影",
    duration: "120s",
    publishedAt: "2025-10-31",
    synopsis: "這是先前手動流程公開的記憶方舟生命故事版本。",
  },
];

const channel = {
  name: "生命光影印象台",
  handle: "@life-lumina",
  url: "https://www.youtube.com/@life-lumina",
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function cleanTitle(title) {
  return String(title || "")
    .replace(/｜BGM修正版/g, "")
    .replace(/\s+--(?=｜)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function titleKey(title) {
  return cleanTitle(title)
    .replace(/｜記憶方舟AI生命光影$/, "")
    .replace(/[：:｜\s-]+/g, "")
    .toLowerCase();
}

function phaseLabel(phase) {
  if (phase === "phase01") return "Phase 01";
  if (phase === "phase02") return "Phase 02";
  if (phase === "manual-public") return "AI重繪版";
  return "特輯";
}

function secondsFromDuration(duration) {
  if (!duration) return null;
  const direct = String(duration).match(/^(\d+)s$/);
  if (direct) return Number(direct[1]);
  const iso = String(duration).match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!iso) return null;
  return Number(iso[1] || 0) * 3600 + Number(iso[2] || 0) * 60 + Number(iso[3] || 0);
}

function displayDuration(duration) {
  const seconds = secondsFromDuration(duration);
  if (!seconds) return duration || "";
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function publicSynopsis(description) {
  if (!description) return "";
  const lines = String(description)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !line.startsWith("#"))
    .filter((line) => !line.startsWith("* "))
    .filter((line) => !line.startsWith("【邀請投稿"))
    .filter((line) => !line.includes("了解更多「記憶方舟」"))
    .filter((line) => !line.includes("訂閱「生命光影印象台」"))
    .filter((line) => !line.includes("投稿您的生命故事"));
  const storyIndex = lines.findIndex((line) => line === "【故事簡介】");
  const candidate = storyIndex >= 0 ? lines[storyIndex + 1] : lines[1] || lines[0];
  return candidate || "";
}

function loadMetadataByTitle(queue) {
  const map = new Map();
  for (const item of queue.queue || []) {
    if (!item.metadata || !fs.existsSync(item.metadata)) continue;
    try {
      const metadata = readJson(item.metadata);
      const key = titleKey(metadata.title || item.title);
      map.set(key, {
        slug: item.slug,
        tags: metadata.tags || [],
        synopsis: publicSynopsis(metadata.description),
      });
    } catch {
      // Ignore stale metadata paths; the source report still has enough public data.
    }
  }
  return map;
}

function loadReleaseByTitle() {
  if (!fs.existsSync(promoteStatusPath)) return new Map();
  const status = readJson(promoteStatusPath);
  const map = new Map();
  for (const post of status.posts || []) {
    if (!post.title || !post.releaseURL || !post.releaseId) continue;
    map.set(titleKey(post.title), {
      videoId: post.releaseId,
      url: post.releaseURL,
      state: post.state,
    });
  }
  return map;
}

function score(video) {
  const notes = (video.notes || []).join(" ");
  let value = 0;
  if (video.phase !== "unknown") value += 20;
  if (notes.includes("目前建議使用")) value += 50;
  if (notes.includes("新配樂修正版")) value += 45;
  if (notes.includes("重複上傳之一")) value -= 40;
  if (notes.includes("不建議使用")) value -= 100;
  return value;
}

const youtubeReport = readJson(youtubeReportPath);
const queue = readJson(queuePath);
const metadataByTitle = loadMetadataByTitle(queue);
const releaseByTitle = loadReleaseByTitle();
const byTitle = new Map();

for (const raw of youtubeReport.videos || []) {
  if (raw.phase !== "phase01" && raw.phase !== "phase02") continue;
  const displayTitle = cleanTitle(raw.title);
  if (excludedTitleFragments.some((fragment) => displayTitle.includes(fragment))) continue;
  if ((raw.notes || []).some((note) => note.includes("不建議使用"))) continue;

  const key = titleKey(displayTitle);
  const existing = byTitle.get(key);
  if (!existing || score(raw) > score(existing.raw)) {
    byTitle.set(key, { raw, displayTitle });
  }
}

const videos = [...byTitle.values()]
  .map(({ raw, displayTitle }) => {
    const key = titleKey(displayTitle);
    const metadata = metadataByTitle.get(key) || {};
    const release = releaseByTitle.get(key);
    if (!release) return null;
    const videoId = release.videoId;
    const url = release.url;
    const phase = raw.phase === "phase01" || raw.phase === "phase02" ? raw.phase : "special";
    return {
      id: videoId,
      title: displayTitle,
      url,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      thumbnailLarge: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
      phase,
      phaseLabel: phaseLabel(raw.phase),
      duration: displayDuration(raw.duration),
      durationRaw: raw.duration || "",
      seconds: secondsFromDuration(raw.duration),
      publishedAt: raw.publishedAt || "",
      tags: metadata.tags || ["生命故事", "記憶方舟", "生命光影印象台"],
      synopsis:
        metadata.synopsis ||
        "這是一段來自「記憶方舟」的生命故事，透過 AI 影像與旁白，保存個人記憶中的珍貴片段。",
    };
  })
  .filter(Boolean);

videos.push(...manualPublicVideos.map((video) => ({
  id: video.id,
  title: video.title,
  url: `https://www.youtube.com/watch?v=${video.id}`,
  embedUrl: `https://www.youtube.com/embed/${video.id}`,
  thumbnail: `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`,
  thumbnailLarge: `https://i.ytimg.com/vi/${video.id}/maxresdefault.jpg`,
  phase: "manual-public",
  phaseLabel: phaseLabel("manual-public"),
  duration: displayDuration(video.duration),
  durationRaw: video.duration,
  seconds: secondsFromDuration(video.duration),
  publishedAt: video.publishedAt,
  tags: ["生命故事", "記憶方舟", "AI重繪版"],
  synopsis: video.synopsis,
})));

videos
  .sort((a, b) => {
    const phaseOrder = { phase01: 1, phase02: 2, "manual-public": 3, special: 4 };
    return (
      (phaseOrder[a.phase] || 9) - (phaseOrder[b.phase] || 9) ||
      a.title.localeCompare(b.title, "zh-Hant")
    );
  });

const data = {
  generatedAt: new Date().toISOString(),
  channel,
  count: videos.length,
  videos,
};

fs.writeFileSync(outputPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Wrote ${videos.length} videos to ${path.relative(repoRoot, outputPath)}`);
