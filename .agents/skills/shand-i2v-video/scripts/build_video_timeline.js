#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

function usage() {
  console.error("usage: build_video_timeline.js [--audio <file[:volume]>] [--fade <seconds>] [--final-fade <seconds>] [--tail-hold <seconds>] <output-dir> <video:seconds> [<video:seconds> ...]");
  process.exit(64);
}

const args = process.argv.slice(2);
const audioInputs = [];
const positional = [];
let fadeSeconds = 0;
let finalFadeSeconds = 0;
let tailHoldSeconds = 0;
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
  } else if (arg === "--tail-hold") {
    tailHoldSeconds = Number(args[++i]);
    if (!Number.isFinite(tailHoldSeconds) || tailHoldSeconds < 0) usage();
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
  const video = item.slice(0, idx);
  const duration = Number(item.slice(idx + 1));
  if (!Number.isFinite(duration) || duration <= 0) usage();
  return { video, duration };
});

const hfDir = path.join(outputDir, "hyperframes_i2v");
fs.mkdirSync(hfDir, { recursive: true });
const videoAssetDir = path.join(hfDir, "assets", "videos");
fs.mkdirSync(videoAssetDir, { recursive: true });
const audioAssetDir = path.join(hfDir, "assets", "audio");
if (audioInputs.length > 0) fs.mkdirSync(audioAssetDir, { recursive: true });
const fontAssetDir = path.join(hfDir, "assets", "fonts");
const subtitleFontFile = path.join(fontAssetDir, "PingFangTC.ttc");
const subtitleFontFamily = fs.existsSync(subtitleFontFile) ? "\"ShandSubtitleTC\", sans-serif" : "\"PingFang TC\", sans-serif";
const subtitleFontFace = fs.existsSync(subtitleFontFile)
  ? `    @font-face { font-family: "ShandSubtitleTC"; src: url("assets/fonts/PingFangTC.ttc") format("truetype-collection"); font-weight: 400 700; }\n`
  : "";

function escapeHTML(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function subtitleHTML(value) {
  // ASS uses \\N for intentional balanced subtitle line breaks. Preserve them
  // in the HTML review timeline instead of letting CSS create orphan glyphs.
  return String(value).split(/\r?\n/).map(escapeHTML).join("<br>");
}

function splitGroup(file) {
  const base = path.basename(file, path.extname(file));
  const match = base.match(/^(.+)_part\d+$/);
  return match ? match[1] : "";
}

function stripNativeAudio(input, output) {
  const result = spawnSync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    input,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-dn",
    "-c:v",
    "copy",
    "-movflags",
    "+faststart",
    output,
  ], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`strip native video audio failed for ${input}: ${result.stderr || result.error || `exit ${result.status}`}`);
  }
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

let start = 0;
const videos = items.map((item, i) => {
  if (!fs.existsSync(item.video)) {
    throw new Error(`video clip not found: ${item.video}`);
  }
  const ext = path.extname(item.video) || ".mp4";
  const assetName = `scene_${String(i + 1).padStart(3, "0")}${ext}`;
  const assetPath = path.join(videoAssetDir, assetName);
  stripNativeAudio(item.video, assetPath);
  const rel = path.relative(hfDir, assetPath).split(path.sep).join("/");
  const group = splitGroup(item.video);
  const prevGroup = i > 0 ? splitGroup(items[i - 1].video) : "";
  const nextGroup = i < items.length - 1 ? splitGroup(items[i + 1].video) : "";
  const fadeIn = !(group && prevGroup === group);
  const fadeOut = !(group && nextGroup === group);
  const timelineDuration = item.duration + (i === items.length - 1 ? tailHoldSeconds : 0);
  const html = `    <video id="video-${i}" class="shot-video clip" src="${rel}" data-start="${start.toFixed(3)}" data-duration="${timelineDuration.toFixed(3)}" data-has-audio="false" data-fade-in="${fadeIn ? "true" : "false"}" data-fade-out="${fadeOut ? "true" : "false"}" preload="auto" playsinline muted loop></video>`;
  start += timelineDuration;
  return html;
});
const subtitles = readASSSubtitles(path.join(outputDir, "subtitles.ass")).map((subtitle, i) => {
  return `    <div id="subtitle-${i}" class="subtitle clip" data-start="${subtitle.start.toFixed(3)}" data-duration="${subtitle.duration.toFixed(3)}">${subtitleHTML(subtitle.text)}</div>`;
});
const audioTrackInputs = audioInputs.map((input, i) => {
  if (!fs.existsSync(input.file)) {
    throw new Error(`audio file not found: ${input.file}`);
  }
  const ext = path.extname(input.file) || ".mp3";
  const assetName = `audio_${String(i + 1).padStart(3, "0")}${ext}`;
  const assetPath = path.join(audioAssetDir, assetName);
  fs.copyFileSync(input.file, assetPath);
  const rel = path.relative(hfDir, assetPath).split(path.sep).join("/");
  return { rel, volume: input.volume, index: i, fadeOut: i > 0 };
});

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <title>xAI Grok I2V Timeline</title>
  <style>
${subtitleFontFace}    * { box-sizing: border-box; }
    html, body { margin: 0; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    #i2v-story { position: relative; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    .shot-video { position: absolute; inset: 0; width: 720px; height: 1280px; object-fit: cover; opacity: 0; display: none; }
    .preview-audio { display: none; }
    .fade-overlay { position: absolute; inset: 0; background: #0f1712; display: none; opacity: 0; pointer-events: none; }
    .subtitle {
      position: absolute;
      left: 48px;
      right: 48px;
      bottom: 224px;
      display: none;
      opacity: 0;
      padding: 10px 18px;
      border-radius: 8px;
      background: rgba(16, 23, 18, 0.64);
      color: white;
      font-family: ${subtitleFontFamily};
      font-size: 48px;
      font-weight: 700;
      line-height: 1.25;
      text-align: center;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.86);
    }
  </style>
</head>
<body>
  <div id="i2v-story" data-composition-id="i2v-story" data-start="0" data-width="720" data-height="1280" data-duration="${start.toFixed(3)}">
${videos.join("\n")}
${subtitles.join("\n")}
${audioTrackInputs.map((input) => `    <audio id="audio-${input.index}" class="preview-audio clip" src="${input.rel}" data-start="0.000" data-duration="${start.toFixed(3)}" data-volume="${input.volume.toFixed(3)}" data-fade-out="${input.fadeOut ? "true" : "false"}" preload="auto"></audio>`).join("\n")}
    <div id="final-fade" class="fade-overlay clip" data-start="${Math.max(0, start - finalFadeSeconds).toFixed(3)}" data-duration="${finalFadeSeconds.toFixed(3)}"></div>
  </div>
  <script>
    (function () {
      var totalDuration = ${start.toFixed(3)};
      var fadeSeconds = ${fadeSeconds.toFixed(3)};
      var finalFadeSeconds = ${finalFadeSeconds.toFixed(3)};
      var videos = Array.prototype.slice.call(document.querySelectorAll('.shot-video')).map(function (el) {
        return {
          el: el,
          start: Number(el.dataset.start),
          duration: Number(el.dataset.duration),
          fadeIn: el.dataset.fadeIn !== 'false',
          fadeOut: el.dataset.fadeOut !== 'false'
        };
      });
      var subtitles = Array.prototype.slice.call(document.querySelectorAll('.subtitle')).map(function (el) {
        return { el: el, start: Number(el.dataset.start), duration: Number(el.dataset.duration) };
      });
      var audios = Array.prototype.slice.call(document.querySelectorAll('.preview-audio')).map(function (el) {
        el.volume = Math.max(0, Math.min(1, Number(el.dataset.volume) || 1));
        return { el: el };
      });
      var finalFade = document.getElementById('final-fade');
      var currentTime = 0;
      var playing = false;
      var unlocked = audios.length === 0;
      function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
      }
      function visualOpacity(t, shot) {
        var local = t - shot.start;
        var duration = shot.duration;
        if (local < 0 || local >= duration) return 0;
        if (fadeSeconds <= 0) return 1;
        var fade = Math.min(fadeSeconds, duration / 2);
        var fadeIn = !shot.fadeIn || shot.start <= 0 ? 1 : local / fade;
        var fadeOut = !shot.fadeOut ? 1 : (duration - local) / fade;
        return Math.min(1, fadeIn, fadeOut);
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
          var fade = audio.el.dataset.fadeOut === 'true' ? finalFadeFactor(t) : 1;
          audio.el.volume = baseVolume * fade;
          var target = t;
          if (Number.isFinite(audio.el.duration)) {
            target = Math.max(0, Math.min(t, Math.max(0, audio.el.duration - 0.01)));
          }
          if (Number.isFinite(audio.el.duration) && t >= audio.el.duration) {
            if (!audio.el.paused) audio.el.pause();
            return;
          }
          if (Math.abs(audio.el.currentTime - target) > 0.08) {
            audio.el.currentTime = target;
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
        videos.forEach(function (shot) {
          var local = t - shot.start;
          var active = local >= 0 && local < shot.duration;
          shot.el.style.display = active ? 'block' : 'none';
          shot.el.style.opacity = active ? String(visualOpacity(t, shot) * finalFadeFactor(t)) : '0';
          if (active) {
            var mediaDuration = Number.isFinite(shot.el.duration) && shot.el.duration > 0 ? shot.el.duration : shot.duration;
            var target = Math.max(0, (local % Math.max(0.001, mediaDuration - 0.001)));
            if (Math.abs(shot.el.currentTime - target) > 0.03) {
              shot.el.currentTime = target;
            }
            if (playing && shot.el.paused) {
              shot.el.play().catch(function () {});
            }
          } else if (!shot.el.paused) {
            shot.el.pause();
          }
        });
        subtitles.forEach(function (subtitle) {
          var active = t >= subtitle.start && t < subtitle.start + subtitle.duration;
          subtitle.el.style.display = active ? 'block' : 'none';
          subtitle.el.style.opacity = active ? String(finalFadeFactor(t)) : '0';
        });
        if (finalFade) {
          var fadeStart = Math.max(0, totalDuration - finalFadeSeconds);
          var activeFade = finalFadeSeconds > 0 && t >= fadeStart;
          finalFade.style.display = activeFade ? 'block' : 'none';
          finalFade.style.opacity = activeFade ? String(1 - finalFadeFactor(t)) : '0';
        }
        syncAudio(t);
      }
      var timeline = {
        seek: function (t) { seek(t); return timeline; },
        play: function () { playing = true; unlockAudio(); seek(currentTime); return timeline; },
        pause: function () {
          playing = false;
          videos.forEach(function (shot) { shot.el.pause(); });
          audios.forEach(function (audio) { audio.el.pause(); });
          return timeline;
        }
      };
      window.__timelines = window.__timelines || {};
      window.__timelines['i2v-story'] = timeline;
      window.__hf = { seek: timeline.seek, pause: timeline.pause };
      document.addEventListener('click', unlockAudio, { once: true });
      seek(0);
    }());
  </script>
</body>
</html>`;

fs.writeFileSync(path.join(hfDir, "index.html"), html);
fs.writeFileSync(
  path.join(hfDir, "package.json"),
  JSON.stringify({ name: "xai-grok-i2v-timeline", version: "1.0.0", private: true }, null, 2) + "\n",
);

console.log(JSON.stringify({
  hyperframes_dir: hfDir,
  index: path.join(hfDir, "index.html"),
  duration_seconds: Number(start.toFixed(3)),
  videos: items.length,
  subtitles: subtitles.length,
  audio_tracks: audioTrackInputs.length,
  fade_seconds: fadeSeconds,
  final_fade_seconds: finalFadeSeconds,
  tail_hold_seconds: tailHoldSeconds,
}));
