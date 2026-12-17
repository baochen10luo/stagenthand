#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function usage() {
  console.error("usage: build_still_timeline.js [--audio <file[:volume[:voice|bgm]]>] [--fade <seconds>] [--final-fade <seconds>] [--motion-plan <motion_plan.tsv>] [--motion-amplitude <0..0.35>] [--motion-duration-cap <seconds>] [--end-card-title <text>] <output-dir> <image:seconds> [<image:seconds> ...]");
  process.exit(64);
}

const args = process.argv.slice(2);
const audioInputs = [];
const positional = [];
let fadeSeconds = 0;
let finalFadeSeconds = 0;
let motionPlanFile = "";
let motionAmplitude = 0.025;
let motionDurationCap = 0;
let endCardTitle = "";

function parseAudioSpec(spec) {
  let file = spec;
  let volume = 1;
  let role = "";
  const roles = new Set(["voice", "bgm", "bed"]);
  let idx = file.lastIndexOf(":");
  if (idx > 0) {
    const maybeRole = file.slice(idx + 1);
    if (roles.has(maybeRole)) {
      role = maybeRole === "bed" ? "bgm" : maybeRole;
      file = file.slice(0, idx);
    }
  }
  idx = file.lastIndexOf(":");
  if (idx > 0) {
    const maybeVolume = Number(file.slice(idx + 1));
    if (Number.isFinite(maybeVolume) && maybeVolume >= 0 && maybeVolume <= 1) {
      volume = maybeVolume;
      file = file.slice(0, idx);
    }
  }
  return { file, volume, role };
}

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--audio") {
    const spec = args[++i];
    if (!spec) usage();
    audioInputs.push(parseAudioSpec(spec));
  } else if (arg === "--fade") {
    fadeSeconds = Number(args[++i]);
    if (!Number.isFinite(fadeSeconds) || fadeSeconds < 0) usage();
  } else if (arg === "--final-fade") {
    finalFadeSeconds = Number(args[++i]);
    if (!Number.isFinite(finalFadeSeconds) || finalFadeSeconds < 0) usage();
  } else if (arg === "--motion-plan") {
    motionPlanFile = args[++i] || "";
    if (!motionPlanFile) usage();
  } else if (arg === "--motion-amplitude") {
    motionAmplitude = Number(args[++i]);
    if (!Number.isFinite(motionAmplitude) || motionAmplitude < 0 || motionAmplitude > 0.35) usage();
  } else if (arg === "--motion-duration-cap") {
    motionDurationCap = Number(args[++i]);
    if (!Number.isFinite(motionDurationCap) || motionDurationCap < 0) usage();
  } else if (arg === "--end-card-title") {
    endCardTitle = args[++i] || "";
    if (!endCardTitle.trim()) usage();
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

function readMotionGroups(file) {
  if (!file) return [];
  if (!fs.existsSync(file)) {
    throw new Error(`motion plan not found: ${file}`);
  }
  const lines = fs.readFileSync(file, "utf8").trim().split(/\r?\n/);
  if (lines.length <= 1) return [];
  const header = lines[0].split("\t");
  const imageIdx = header.indexOf("image");
  const motionIdx = header.indexOf("motion");
  const durationIdx = header.indexOf("motion_group_duration");
  if (imageIdx < 0 || motionIdx < 0 || durationIdx < 0) {
    throw new Error(`motion plan missing required columns: ${file}`);
  }
  const rows = lines.slice(1).map((line) => {
    const parts = line.split("\t");
    return {
      image: path.resolve(parts[imageIdx] || ""),
      motion: parts[motionIdx] || "none",
      duration: Number(parts[durationIdx] || 0),
    };
  }).filter((row) => row.image && row.motion);
  const groups = [];
  for (const row of rows) {
    const prev = groups[groups.length - 1];
    if (prev && prev.image === row.image && prev.motion === row.motion) {
      prev.duration = Math.max(prev.duration, row.duration || 0);
    } else {
      groups.push({ ...row });
    }
  }
  return groups;
}

function assignMotionGroups(items, file) {
  const groups = readMotionGroups(file);
  let cursor = 0;
  return items.map((item) => {
    const image = path.resolve(item.image);
    while (cursor < groups.length && groups[cursor].image !== image) cursor += 1;
    if (cursor >= groups.length) return { mode: "none", duration: item.duration };
    const group = groups[cursor];
    cursor += 1;
    const duration = Number.isFinite(group.duration) && group.duration > 0 ? group.duration : item.duration;
    return {
      mode: group.motion,
      duration: motionDurationCap > 0 ? Math.min(duration, motionDurationCap) : duration,
    };
  });
}

function fileHash(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
}

let start = 0;
const sceneMotions = assignMotionGroups(items, motionPlanFile);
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
  const motion = sceneMotions[i] || { mode: "none", duration: item.duration };
  const html = `    <img id="scene-${i}" class="scene clip" src="${src}" data-start="${start.toFixed(3)}" data-duration="${item.duration.toFixed(3)}" data-motion="${escapeHTML(motion.mode)}" data-motion-duration="${Number(motion.duration || item.duration).toFixed(3)}" alt="scene ${i + 1}">`;
  start += item.duration;
  return html;
});
const subtitles = readASSSubtitles(path.join(outputDir, "subtitles.ass")).map((subtitle, i) => {
  return `    <div id="subtitle-${i}" class="subtitle clip" data-start="${subtitle.start.toFixed(3)}" data-duration="${subtitle.duration.toFixed(3)}">${escapeHTML(subtitle.text)}</div>`;
});
const endCardStart = items.length > 0 ? start - items[items.length - 1].duration : 0;
const endCardOverlay = endCardTitle
  ? `    <div id="end-card-title" class="end-card-title clip" data-start="${endCardStart.toFixed(3)}" data-duration="${items[items.length - 1].duration.toFixed(3)}">${escapeHTML(endCardTitle.trim())}</div>`
  : "";
let audioTrackInputs = audioInputs.map((input, i) => {
  if (!fs.existsSync(input.file)) {
    throw new Error(`audio file not found: ${input.file}`);
  }
  const ext = path.extname(input.file) || ".mp3";
  const assetName = `audio_${String(i + 1).padStart(3, "0")}${ext}`;
  const assetPath = path.join(audioAssetDir, assetName);
  fs.copyFileSync(input.file, assetPath);
  const rel = path.relative(hfDir, assetPath).split(path.sep).join("/");
  const role = input.role || (i === 0 ? "voice" : "bgm");
  return { rel: `${rel}?v=${fileHash(assetPath)}`, volume: input.volume, index: i, role };
});

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <title>xAI Grok Static Timeline</title>
  <style>
${subtitleFontFace}    * { box-sizing: border-box; }
    html, body { margin: 0; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    #static-story { position: relative; width: 720px; height: 1280px; overflow: hidden; background: #0f1712; }
    .scene {
      position: absolute;
      inset: 0;
      width: 720px;
      height: 1280px;
      object-fit: cover;
      opacity: 0;
      display: none;
      transform-origin: center center;
      will-change: transform, opacity;
    }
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
      white-space: pre-line;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.86);
    }
    .end-card-title {
      position: absolute;
      left: 54px;
      right: 54px;
      top: 840px;
      display: none;
      opacity: 0;
      padding: 22px 26px;
      border-radius: 8px;
      background: linear-gradient(180deg, rgba(12, 16, 12, 0.18), rgba(12, 16, 12, 0.72));
      color: white;
      font-family: ${subtitleFontFamily};
      font-size: 58px;
      font-weight: 800;
      line-height: 1.16;
      text-align: center;
      white-space: pre-line;
      text-shadow: 0 3px 10px rgba(0, 0, 0, 0.92);
    }
  </style>
</head>
<body>
  <div id="static-story" data-composition-id="static-story" data-start="0" data-width="720" data-height="1280" data-duration="${start.toFixed(3)}">
${scenes.join("\n")}
${subtitles.join("\n")}
${endCardOverlay}
${audioTrackInputs.map((input) => {
  const shouldLoop = input.role === "bgm";
  const loopAttr = shouldLoop ? " loop" : "";
  return `    <audio id="audio-${input.index}" class="preview-audio clip" src="${input.rel}" data-start="0.000" data-duration="${start.toFixed(3)}" data-volume="${input.volume.toFixed(3)}" data-role="${input.role}" data-loop="${shouldLoop ? "true" : "false"}"${loopAttr} preload="auto"></audio>`;
}).join("\n")}
    <div id="final-fade" class="fade-overlay clip" data-start="${Math.max(0, start - finalFadeSeconds).toFixed(3)}" data-duration="${finalFadeSeconds.toFixed(3)}"></div>
  </div>
  <script>
    (function () {
      var totalDuration = ${start.toFixed(3)};
      var fadeSeconds = ${fadeSeconds.toFixed(3)};
      var finalFadeSeconds = ${finalFadeSeconds.toFixed(3)};
      var motionAmplitude = ${motionAmplitude.toFixed(5)};
      var scenes = Array.prototype.slice.call(document.querySelectorAll('.scene')).map(function (el) {
        return {
          el: el,
          start: Number(el.dataset.start),
          duration: Number(el.dataset.duration),
          motion: el.dataset.motion || 'none',
          motionDuration: Number(el.dataset.motionDuration) || Number(el.dataset.duration)
        };
      });
      var subtitles = Array.prototype.slice.call(document.querySelectorAll('.subtitle')).map(function (el) {
        return { el: el, start: Number(el.dataset.start), duration: Number(el.dataset.duration) };
      });
      var endCardTitle = document.getElementById('end-card-title');
      var subtitleFadeSeconds = 0.120;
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
      function easeInOutSine(value) {
        var p = clamp(value, 0, 1);
        return -(Math.cos(Math.PI * p) - 1) / 2;
      }
      function motionTransform(scene, t) {
        if (!scene.motion || scene.motion === 'none' || motionAmplitude <= 0) {
          return 'translate3d(0, 0, 0) scale(1)';
        }
        var local = clamp(t - scene.start, 0, scene.duration);
        var progress = easeInOutSine(local / Math.max(0.001, scene.motionDuration));
        var scale = 1;
        var tx = 0;
        var ty = 0;
        var panX = 720 * motionAmplitude;
        var panY = 1280 * motionAmplitude;
        if (scene.motion === 'zoom_in') {
          scale = 1 + motionAmplitude * progress;
        } else if (scene.motion === 'zoom_out') {
          scale = 1 + motionAmplitude * (1 - progress);
        } else if (scene.motion === 'pan_left') {
          scale = 1 + motionAmplitude;
          tx = panX * (0.5 - progress);
        } else if (scene.motion === 'pan_right') {
          scale = 1 + motionAmplitude;
          tx = panX * (progress - 0.5);
        } else if (scene.motion === 'pan_up') {
          scale = 1 + motionAmplitude;
          ty = panY * (0.5 - progress);
        } else if (scene.motion === 'pan_down') {
          scale = 1 + motionAmplitude;
          ty = panY * (progress - 0.5);
        }
        return 'translate3d(' + tx.toFixed(3) + 'px, ' + ty.toFixed(3) + 'px, 0) scale(' + scale.toFixed(6) + ')';
      }
      function visualOpacity(t, start, duration) {
        var local = t - start;
        if (local < 0 || local >= duration) return 0;
        if (fadeSeconds <= 0) return 1;
        var fade = Math.min(fadeSeconds, duration / 2);
        var fadeIn = start <= 0 ? 1 : local / fade;
        return Math.min(1, fadeIn, (duration - local) / fade);
      }
      function currentSubtitle(t) {
        var active = null;
        subtitles.forEach(function (subtitle) {
          if (t >= subtitle.start && t < subtitle.start + subtitle.duration) {
            if (!active || subtitle.start >= active.start) active = subtitle;
          }
        });
        return active;
      }
      function subtitleOpacity(subtitle, t) {
        var local = t - subtitle.start;
        if (local < 0 || local >= subtitle.duration) return 0;
        var fade = Math.min(subtitleFadeSeconds, subtitle.duration / 3);
        if (fade <= 0) return 1;
        return clamp(local / fade, 0, 1);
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
          var role = audio.el.dataset.role || 'bgm';
          var loop = audio.el.dataset.loop === 'true';
          audio.el.volume = baseVolume * (role === 'voice' ? 1 : finalFadeFactor(t));
          var target = t;
          if (Number.isFinite(audio.el.duration) && audio.el.duration > 0) {
            if (role === 'voice' && t >= audio.el.duration) {
              if (!audio.el.paused) audio.el.pause();
              audio.el.currentTime = Math.max(0, audio.el.duration - 0.01);
              return;
            }
            if (loop && audio.el.duration > 0.05) {
              target = t % audio.el.duration;
            } else {
              target = Math.max(0, Math.min(t, Math.max(0, audio.el.duration - 0.01)));
            }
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
        scenes.forEach(function (scene) {
          var active = t >= scene.start && t < scene.start + scene.duration;
          scene.el.style.display = active ? 'block' : 'none';
          scene.el.style.opacity = active ? String(visualOpacity(t, scene.start, scene.duration)) : '0';
          scene.el.style.transform = active ? motionTransform(scene, t) : 'translate3d(0, 0, 0) scale(1)';
        });
        var activeSubtitle = currentSubtitle(t);
        subtitles.forEach(function (subtitle) {
          var active = subtitle === activeSubtitle;
          subtitle.el.style.display = active ? 'block' : 'none';
          subtitle.el.style.opacity = active ? String(subtitleOpacity(subtitle, t)) : '0';
        });
        if (endCardTitle) {
          var titleStart = Number(endCardTitle.dataset.start) || 0;
          var titleDuration = Number(endCardTitle.dataset.duration) || 0;
          var titleLocal = t - titleStart;
          var titleActive = titleLocal >= 0 && titleLocal < titleDuration;
          var titleFade = Math.min(0.28, titleDuration / 3);
          var titleOpacity = titleActive
            ? Math.min(1, titleFade > 0 ? titleLocal / titleFade : 1, titleFade > 0 ? (titleDuration - titleLocal) / titleFade : 1)
            : 0;
          endCardTitle.style.display = titleActive ? 'block' : 'none';
          endCardTitle.style.opacity = String(Math.max(0, titleOpacity));
        }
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
  end_card_title: endCardTitle.trim() || null,
  fade_seconds: Number(fadeSeconds.toFixed(3)),
  final_fade_seconds: Number(finalFadeSeconds.toFixed(3)),
}));
