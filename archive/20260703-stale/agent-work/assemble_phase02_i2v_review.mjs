import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const OUTPUT_ROOT = 'outputs/memory-ark-phase02-i2v-v1';
const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 30;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function existsNonEmpty(file) {
  try {
    return fs.statSync(file).size > 0;
  } catch {
    return false;
  }
}

function readTSV(file) {
  const [header, ...lines] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const keys = header.split('\t');
  return lines.filter(Boolean).map((line) => {
    const values = line.split('\t');
    return Object.fromEntries(keys.map((key, i) => [key, values[i] ?? '']));
  });
}

function findFirstFile(dir, patterns) {
  if (!fs.existsSync(dir)) return '';
  const files = fs.readdirSync(dir).map((name) => path.join(dir, name));
  for (const pattern of patterns) {
    const found = files.find((file) => pattern.test(path.basename(file)));
    if (found) return found;
  }
  return '';
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited ${code}\n${stderr}`));
    });
  });
}

function ffprobeDuration(file) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(stderr));
      else resolve(Number(stdout.trim()));
    });
  });
}

function assTimeToSeconds(value) {
  const match = /^(\d+):(\d\d):(\d\d)\.(\d\d)$/.exec(value.trim());
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 100;
}

function parseAssCaptions(file) {
  if (!file || !existsNonEmpty(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line) => {
    if (!line.startsWith('Dialogue:')) return [];
    const body = line.slice('Dialogue:'.length).trim();
    const parts = body.split(',');
    if (parts.length < 10) return [];
    const text = parts.slice(9).join(',')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\\N/g, '\n')
      .replace(/\\h/g, ' ')
      .trim();
    if (!text) return [];
    return [{ start: assTimeToSeconds(parts[1]), end: assTimeToSeconds(parts[2]), text }];
  });
}

function htmlEscape(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function writePreviewHTML(outDir, slug, videoFile, captions) {
  const previewDir = path.join(outDir, 'hyperframes_i2v_v1_preview');
  ensureDir(previewDir);
  const videoRel = path.relative(previewDir, videoFile).replaceAll(path.sep, '/');
  fs.writeFileSync(path.join(previewDir, 'captions.json'), `${JSON.stringify(captions, null, 2)}\n`);
  fs.writeFileSync(path.join(previewDir, 'index.html'), `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(slug)} I2V Review</title>
  <style>
    html, body { margin: 0; min-height: 100%; background: #111; color: #f6f2ea; font-family: -apple-system, BlinkMacSystemFont, "Noto Sans TC", sans-serif; }
    main { min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; }
    .stage { position: relative; width: min(420px, 100%); aspect-ratio: 9 / 16; background: #000; box-shadow: 0 18px 48px rgba(0,0,0,.42); overflow: hidden; }
    video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .caption { position: absolute; left: 7%; right: 7%; bottom: 8%; min-height: 3.2em; display: grid; place-items: center; text-align: center; font-size: clamp(20px, 5vw, 30px); line-height: 1.35; font-weight: 700; text-shadow: 0 2px 4px #000, 0 0 12px #000; white-space: pre-line; pointer-events: none; }
    .meta { position: fixed; left: 16px; top: 12px; right: 16px; display: flex; justify-content: center; font-size: 13px; opacity: .72; pointer-events: none; }
  </style>
</head>
<body>
  <main>
    <div class="meta">${htmlEscape(slug)} · I2V v1 review</div>
    <div class="stage">
      <video id="video" src="${htmlEscape(videoRel)}" controls playsinline preload="metadata"></video>
      <div id="caption" class="caption"></div>
    </div>
  </main>
  <script>
    const captions = ${JSON.stringify(captions)};
    const video = document.getElementById('video');
    const caption = document.getElementById('caption');
    function updateCaption() {
      const t = video.currentTime;
      const cue = captions.find((item) => t >= item.start && t <= item.end);
      caption.textContent = cue ? cue.text : '';
      requestAnimationFrame(updateCaption);
    }
    updateCaption();
  </script>
</body>
</html>
`);
}

function latestStaticDir(summary) {
  return summary.source_static_dir || '';
}

async function assembleTitle(slug) {
  const outDir = path.join(OUTPUT_ROOT, slug);
  const planFile = path.join(outDir, 'i2v_v1_plan.tsv');
  const summaryFile = path.join(outDir, 'i2v_v1_run_summary.json');
  if (!existsNonEmpty(planFile) || !existsNonEmpty(summaryFile)) return { slug, status: 'missing_plan' };

  const summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
  const rows = readTSV(planFile).map((row) => ({ ...row, timeline_duration: Number(row.timeline_duration) }));
  const missing = rows.filter((row) => !existsNonEmpty(row.output)).map((row) => row.item);
  if (missing.length) return { slug, status: 'incomplete', missing };

  const tmpDir = path.join(outDir, 'assembly_tmp');
  const reviewDir = path.join(outDir, 'review');
  ensureDir(tmpDir);
  ensureDir(reviewDir);

  const segmentFiles = [];
  for (const row of rows) {
    const segment = path.join(tmpDir, `${row.item}.mp4`);
    segmentFiles.push(segment);
    if (existsNonEmpty(segment)) continue;
    const duration = row.timeline_duration.toFixed(3);
    await run('ffmpeg', [
      '-y',
      '-i', row.output,
      '-an',
      '-vf', `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=increase,crop=${WIDTH}:${HEIGHT},fps=${FPS},tpad=stop_mode=clone:stop_duration=2,trim=duration=${duration},setpts=PTS-STARTPTS,format=yuv420p`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-movflags', '+faststart',
      segment,
    ]);
  }

  const concatFile = path.join(tmpDir, 'segments.ffconcat');
  fs.writeFileSync(concatFile, segmentFiles.map((file) => `file '${path.resolve(file).replaceAll("'", "'\\''")}'`).join('\n') + '\n');
  const silentVideo = path.join(reviewDir, `${slug}-i2v-v1-silent.mp4`);
  await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatFile, '-c', 'copy', silentVideo]);

  const totalDuration = rows.reduce((sum, row) => sum + row.timeline_duration, 0);
  const staticDir = latestStaticDir(summary);
  const voiceFile = findFirstFile(staticDir, [/^narration_.*_v5_clean\.mp3$/, /^narration_.*_v5\.mp3$/]);
  const musicFile = findFirstFile(path.join(path.dirname(staticDir), 'music'), [/\.mp3$/]);
  const sourceVideo = path.join(reviewDir, `${slug}-i2v-v1-review-source.mp4`);
  if (voiceFile && musicFile) {
    await run('ffmpeg', [
      '-y',
      '-i', silentVideo,
      '-i', voiceFile,
      '-stream_loop', '-1',
      '-i', musicFile,
      '-filter_complex', `[1:a]volume=1.0,atrim=0:${totalDuration.toFixed(3)},asetpts=PTS-STARTPTS[voice];[2:a]volume=0.18,atrim=0:${totalDuration.toFixed(3)},asetpts=PTS-STARTPTS[bgm];[voice][bgm]amix=inputs=2:duration=longest:dropout_transition=2,atrim=0:${totalDuration.toFixed(3)}[a]`,
      '-map', '0:v:0',
      '-map', '[a]',
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      '-shortest',
      sourceVideo,
    ]);
  } else if (voiceFile) {
    await run('ffmpeg', ['-y', '-i', silentVideo, '-i', voiceFile, '-map', '0:v:0', '-map', '1:a:0', '-t', totalDuration.toFixed(3), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', sourceVideo]);
  } else {
    fs.copyFileSync(silentVideo, sourceVideo);
  }

  const lowVideo = path.join(reviewDir, `${slug}-i2v-v1-review-low-540p.mp4`);
  await run('ffmpeg', [
    '-y',
    '-i', sourceVideo,
    '-vf', 'scale=304:540:force_original_aspect_ratio=increase,crop=304:540,fps=30,format=yuv420p',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    lowVideo,
  ]);

  const subtitleFile = findFirstFile(staticDir, [/^subtitles_v5_clean\.ass$/, /^subtitles\.ass$/]);
  const captions = parseAssCaptions(subtitleFile);
  writePreviewHTML(outDir, slug, sourceVideo, captions);

  const duration = await ffprobeDuration(sourceVideo);
  const manifest = {
    status: 'ok',
    slug,
    source_video: sourceVideo,
    low_video: lowVideo,
    html_preview: path.join(outDir, 'hyperframes_i2v_v1_preview', 'index.html'),
    timeline_duration: Number(totalDuration.toFixed(3)),
    output_duration: Number(duration.toFixed(3)),
    clips: rows.length,
    subtitles: captions.length,
    subtitle_mode: 'html_overlay',
    audio: {
      voice: voiceFile,
      music: musicFile,
    },
    updated_at: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, 'i2v_v1_assembly_summary.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

async function main() {
  const slugs = fs.readdirSync(OUTPUT_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('memoryark-'))
    .map((entry) => entry.name)
    .sort();
  const results = [];
  for (const slug of slugs) {
    console.log(`[assemble] ${slug}`);
    const result = await assembleTitle(slug);
    console.log(`[${result.status}] ${slug}`);
    results.push(result);
  }
  fs.writeFileSync(path.join(OUTPUT_ROOT, 'batch_i2v_v1_assembly_summary.json'), `${JSON.stringify({
    status: results.every((item) => item.status === 'ok' || item.status === 'incomplete') ? 'partial' : 'failed',
    results,
    updated_at: new Date().toISOString(),
  }, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
