#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function usage() {
  console.error("usage: build_still_timeline.js [--audio <file[:volume]>] [--fade <seconds>] [--final-fade <seconds>] <output-dir> <image:seconds> [<image:seconds> ...]");
  process.exit(64);
}

const args = process.argv.slice(2);
const audioInputs = [];
const positional = [];
let fadeSeconds = 0;
let finalFadeSeconds = 0;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--audio") {
    const spec = args[++i];
    if (!spec) usage();
    const idx = spec.lastIndexOf(":");
    let file = spec;
    let volume = 1;
    if (idx > 0) {
      const maybeVolume = Number(spec.slice(idx + 1));
      if (Number.isFinite(maybeVolume) && maybeVolume >= 0 && maybeVolume <= 1) {
        file = spec.slice(0, idx);
        volume = maybeVolume;
      }
    }
    audioInputs.push({ file, volume });
  } else if (arg === "--fade") {
    fadeSeconds = Number(args[++i]);
    if (!Number.isFinite(fadeSeconds) || fadeSeconds < 0) usage();
  } else if (arg === "--final-fade") {
    finalFadeSeconds = Number(args[++i]);
    if (!Number.isFinite(finalFadeSeconds) || finalFadeSeconds < 0) usage();
  } else if (arg === "--help" || arg === "-h") {
    usage();
  } else {
    positional.push(arg);
  }
}

if (positional.length < 2) usage();

const outputDir = positional[0];
const items = positional.slice(1).map((item) => {
  const idx = item.lastIndexOf(":");
  if (idx < 1) usage();
  const image = item.slice(0, idx);
  const duration = Number(item.slice(idx + 1));
  if (!Number.isFinite(duration) || duration <= 0) usage();
  return { image, duration };
});

const hfDir = path.join(outputDir, "hyperframes");
fs.mkdirSync(hfDir, { recursive: true });
const stillAssetDir = path.join(hfDir, "assets", "stills");
fs.mkdirSync(stillAssetDir, { recursive: true });
const audioAssetDir = path.join(hfDir, "assets", "audio");
if (audioInputs.length > 0) fs.mkdirSync(audioAssetDir, { recursive: true });

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function assTimeToSeconds(value) {
  const match = String(value).trim().match(/^(\d+):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!match) return NaN;
  const frac = (match[4] || "").padEnd(3, "0").slice(0, 3);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(frac || 0) / 1000;
}

function readASSSubtitles(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter((line) => line.startsWith("Dialogue:"))
    .map((line) => {
      const body = line.replace(/^Dialogue:\s*/, "");
      const parts = body.split(",");
      if (parts.length < 10) return null;
      const start = assTimeToSeconds(parts[1]);
      const end = assTimeToSeconds(parts[2]);
      const text = parts.slice(9).join(",").replace(/\\N/g, "\n").trim();
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) return null;
      return { start, duration: end - start, text };
    })
    .filter(Boolean);
}

function fileHash(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
}

let start = 0;
const scenes = items.map((item, i) => {
  if (!fs.existsSync(item.image)) {
    throw new Error(`still image not found: ${item.image}`);
  }
  const ext = path.extname(item.image) || ".jpg";
  const assetName = `scene_${String(i + 1).padStart(3, "0")}${ext}`;
  const assetPath = path.join(stillAssetDir, assetName);
  fs.copyFileSync(item.image, assetPath);
  const rel = path.relative(hfDir, assetPath).split(path.sep).join("/");
  const src = `${rel}?v=${fileHash(assetPath)}`;
  const html = `    <img id="scene-${i}" class="scene clip" src="${src}" data-start="${start.toFixed(3)}" data-duration="${item.duration.toFixed(3)}" alt="scene ${i + 1}">`;
  start += item.duration;
  return html;
});
const subtitles = readASSSubtitles(path.join(outputDir, "subtitles.ass")).map((subtitle, i) => {
  return `    <div id="subtitle-${i}" class="subtitle clip" data-start="${subtitle.start.toFixed(3)}" data-duration="${subtitle.duration.toFixed(3)}">${escapeHTML(subtitle.text)}</div>`;
});
let audioTrackInputs = audioInputs.map((input, i) => {
  if (!fs.existsSync(input.file)) {
    throw new Error(`audio file not found: ${input.file}`);
  }
  const ext = path.extname(input.file) || ".mp3";
  const assetName = `audio_${String(i + 1).padStart(3, "0")}${ext}`;
  const assetPath = path.join(audioAssetDir, assetName);
  fs.copyFileSync(input.file, assetPath);
  const rel = path.relative(hfDir, assetPath).split(path.sep).join("/");
  return { rel: `${rel}?v=${fileHash(assetPath)}`, volume: input.volume, index: i };
});

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <title>xAI Grok Static Timeline</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    #static-story { position: relative; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    .scene { position: absolute; inset: 0; width: 720px; height: 1280px; object-fit: cover; opacity: 0; display: none; }
    .preview-audio { display: none; }
    .fade-overlay { position: absolute; inset: 0; background: #0f1712; display: none; opacity: 0; pointer-events: none; }
    .subtitle {
      position: absolute;
      left: 48px;
      right: 48px;
      bottom: 92px;
      display: none;
      opacity: 0;
      padding: 10px 18px;
      border-radius: 8px;
      background: rgba(16, 23, 18, 0.64);
      color: white;
      font-family: "Noto Sans TC", sans-serif;
      font-size: 48px;
      font-weight: 700;
      line-height: 1.25;
      text-align: center;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.86);
    }
  </style>
</head>
<body>
  <div id="static-story" data-composition-id="static-story" data-start="0" data-width="720" data-height="1280" data-duration="${start.toFixed(3)}">
${scenes.join("\n")}
${subtitles.join("\n")}
${audioTrackInputs.map((input) => `    <audio id="audio-${input.index}" class="preview-audio clip" src="${input.rel}" data-start="0.000" data-duration="${start.toFixed(3)}" data-volume="${input.volume.toFixed(3)}" preload="auto"></audio>`).join("\n")}
    <div id="final-fade" class="fade-overlay clip" data-start="${Math.max(0, start - finalFadeSeconds).toFixed(3)}" data-duration="${finalFadeSeconds.toFixed(3)}"></div>
  </div>
  <script>
    (function () {
      var totalDuration = ${start.toFixed(3)};
      var fadeSeconds = ${fadeSeconds.toFixed(3)};
      var finalFadeSeconds = ${finalFadeSeconds.toFixed(3)};
      var scenes = Array.prototype.slice.call(document.querySelectorAll('.scene')).map(function (el) {
        return { el: el, start: Number(el.dataset.start), duration: Number(el.dataset.duration) };
      });
      var subtitles = Array.prototype.slice.call(document.querySelectorAll('.subtitle')).map(function (el) {
        return { el: el, start: Number(el.dataset.start), duration: Number(el.dataset.duration) };
      });
      var audios = Array.prototype.slice.call(document.querySelectorAll('.preview-audio')).map(function (el) {
        el.volume = Math.max(0, Math.min(1, Number(el.dataset.volume) || 1));
        return { el: el };
      });
      var currentTime = 0;
      var playing = false;
      var unlocked = audios.length === 0;
      var finalFade = document.getElementById('final-fade');
      function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
      }
      function visualOpacity(t, start, duration) {
        var local = t - start;
        if (local < 0 || local >= duration) return 0;
        if (fadeSeconds <= 0) return 1;
        var fade = Math.min(fadeSeconds, duration / 2);
        var fadeIn = start <= 0 ? 1 : local / fade;
        return Math.min(1, fadeIn, (duration - local) / fade);
      }
      function finalFadeFactor(t) {
        if (finalFadeSeconds <= 0) return 1;
        var fadeStart = Math.max(0, totalDuration - finalFadeSeconds);
        if (t < fadeStart) return 1;
        return 1 - clamp((t - fadeStart) / finalFadeSeconds, 0, 1);
      }
      function syncAudio(t) {
        audios.forEach(function (audio) {
          var baseVolume = Math.max(0, Math.min(1, Number(audio.el.dataset.volume) || 1));
          audio.el.volume = baseVolume * finalFadeFactor(t);
          if (Number.isFinite(audio.el.duration)) {
            t = Math.max(0, Math.min(t, Math.max(0, audio.el.duration - 0.01)));
          }
          if (Math.abs(audio.el.currentTime - t) > 0.08) {
            audio.el.currentTime = t;
          }
          if (playing && audio.el.paused) {
            audio.el.play().catch(function () {});
          }
        });
      }
      function unlockAudio() {
        if (unlocked) return;
        unlocked = true;
        audios.forEach(function (audio) {
          audio.el.muted = true;
          audio.el.play().then(function () {
            audio.el.pause();
            audio.el.currentTime = currentTime;
            audio.el.muted = false;
          }).catch(function () {
            audio.el.muted = false;
          });
        });
      }
      function seek(t) {
        t = Number(t) || 0;
        currentTime = t;
        scenes.forEach(function (scene) {
          var active = t >= scene.start && t < scene.start + scene.duration;
          scene.el.style.display = active ? 'block' : 'none';
          scene.el.style.opacity = active ? String(visualOpacity(t, scene.start, scene.duration)) : '0';
        });
        subtitles.forEach(function (subtitle) {
          var active = t >= subtitle.start && t < subtitle.start + subtitle.duration;
          subtitle.el.style.display = active ? 'block' : 'none';
          subtitle.el.style.opacity = active ? '1' : '0';
        });
        if (finalFade) {
          var fadeStart = Math.max(0, totalDuration - finalFadeSeconds);
          var fadeActive = finalFadeSeconds > 0 && t >= fadeStart;
          finalFade.style.display = fadeActive ? 'block' : 'none';
          finalFade.style.opacity = fadeActive ? String(clamp((t - fadeStart) / finalFadeSeconds, 0, 1)) : '0';
        }
        syncAudio(t);
      }
      var timeline = {
        seek: function (t) { seek(t); return timeline; },
        play: function () {
          playing = true;
          unlockAudio();
          syncAudio(currentTime);
          audios.forEach(function (audio) { audio.el.play().catch(function () {}); });
          return timeline;
        },
        pause: function () {
          playing = false;
          audios.forEach(function (audio) { audio.el.pause(); });
          return timeline;
        }
      };
      document.addEventListener('pointerdown', unlockAudio, { once: true });
      document.addEventListener('keydown', unlockAudio, { once: true });
      window.__timelines = window.__timelines || {};
      window.__timelines['static-story'] = timeline;
      window.__hf = { seek: timeline.seek, play: timeline.play, pause: timeline.pause };
      seek(0);
    }());
  </script>
</body>
</html>`;

fs.writeFileSync(path.join(hfDir, "index.html"), html);
fs.writeFileSync(
  path.join(hfDir, "package.json"),
  JSON.stringify({ name: "xai-grok-static-timeline", version: "1.0.0", private: true }, null, 2) + "\n",
);

console.log(JSON.stringify({
  hyperframes_dir: hfDir,
  index: path.join(hfDir, "index.html"),
  duration_seconds: Number(start.toFixed(3)),
  scenes: items.length,
  subtitles: subtitles.length,
  audio_tracks: audioInputs.length,
  fade_seconds: Number(fadeSeconds.toFixed(3)),
  final_fade_seconds: Number(finalFadeSeconds.toFixed(3)),
}));
