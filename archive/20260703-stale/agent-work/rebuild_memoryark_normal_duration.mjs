import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const outRoot = join(root, 'outputs/memoryark-normal-duration-20260624');
const subtitleCss = { left: '64px', right: '64px', bottom: '360px', fontSize: '46px' };
const endCardSeconds = 3;
const keepRatio = 0.72;

const jobs = [
  ['phase02', 'memoryark-digital-navigator', 'outputs/memory-ark-phase02-static-v1/memoryark-digital-navigator/hyperframes-final-v5-titlecard'],
  ['phase02', 'memoryark-wall-sakura-flavor', 'outputs/memory-ark-phase02-static-v1/memoryark-wall-sakura-flavor/hyperframes-final-v5-titlecard'],
  ['phase02', 'memoryark-golden-age-adventure', 'outputs/memory-ark-phase02-static-v1/memoryark-golden-age-adventure/hyperframes-final-v5-titlecard'],
  ['phase01', 'memoryark-phase01-wu-huimei', 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-wu-huimei/hyperframes-final-v5-titlecard'],
  ['phase01', 'memoryark-phase01-xie-shuru', 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-xie-shuru/hyperframes-final-v5-titlecard'],
  ['phase01', 'memoryark-phase01-zeng-yueman', 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-zeng-yueman/hyperframes-final-v5-titlecard'],
  ['phase01', 'memoryark-phase01-zhuang-yongxin', 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-zhuang-yongxin/hyperframes-final-v5-titlecard'],
].map(([phase, slug, source]) => ({ phase, slug, source: join(root, source) }));

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: options.cwd || root,
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
  });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed\n${result.stdout || ''}\n${result.stderr || ''}`);
  }
  return result.stdout || '';
}

function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}

function duration(file) {
  return Number(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ], { encoding: 'utf8' }).trim());
}

function readJSON(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function chars(text) {
  return Array.from(String(text || '').replace(/\s+/g, '')).length;
}

function selectCues(cues) {
  const desired = Math.max(28, Math.round(cues.length * keepRatio));
  const selected = [];
  const seen = new Set();
  for (let i = 0; i < desired; i += 1) {
    const index = Math.round((i * (cues.length - 1)) / (desired - 1));
    if (!seen.has(index)) {
      selected.push(cues[index]);
      seen.add(index);
    }
  }
  return selected;
}

function cueText(cue) {
  return cue.narration || cue.subtitle || cue.text || '';
}

function phase02Image(renderInputs, imageNumber) {
  const dir = renderInputs.image_dir;
  const files = readdirSync(dir)
    .filter((file) => /\.(png|jpg|jpeg|webp)$/i.test(file))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const file = files[Math.max(0, Math.min(files.length - 1, Number(imageNumber || 1) - 1))];
  if (!file) throw new Error(`missing image in ${dir}`);
  return join(dir, file);
}

function patchSubtitleCss(file) {
  let html = readFileSync(file, 'utf8');
  html = html
    .replace(/left:\s*\d+px;/u, `left: ${subtitleCss.left};`)
    .replace(/right:\s*\d+px;/u, `right: ${subtitleCss.right};`)
    .replace(/bottom:\s*\d+px;/u, `bottom: ${subtitleCss.bottom};`)
    .replace(/font-size:\s*\d+px;/u, `font-size: ${subtitleCss.fontSize};`);
  writeFileSync(file, html);
}

function renderOne(job) {
  const inputs = readJSON(join(job.source, 'memoryark_static_v5_render_inputs.json'));
  const allCues = readJSON(join(job.source, 'cue_plan_v5.json'));
  const selected = selectCues(Array.isArray(allCues) ? allCues : allCues.cues);
  const dest = join(outRoot, job.phase, job.slug);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(join(dest, 'voice_segments'), { recursive: true });

  const segmentFiles = [];
  const normalized = selected.map((cue, index) => {
    const text = cueText(cue);
    const sourceSegment = cue.voice_segment || join(job.source, 'voice_segments', `voice_${String((cue.index || index + 1)).padStart(3, '0')}_${basename(inputs.voice).match(/narration_xai_(.+?)_v5/u)?.[1] || ''}.mp3`);
    if (!existsSync(sourceSegment)) throw new Error(`${job.slug}: missing voice segment for ${text}`);
    const segment = join(dest, 'voice_segments', `voice_${String(index + 1).padStart(3, '0')}.mp3`);
    copyFileSync(sourceSegment, segment);
    writeFileSync(`${segment}.txt`, `${text}\n`);
    segmentFiles.push(segment);
    return {
      scene: index + 1,
      image: typeof cue.image === 'string' ? cue.image : phase02Image(inputs, cue.image),
      narration: text,
      source_index: cue.index || cue.scene || index + 1,
      voice_segment: segment,
      voice_duration: Number(duration(segment).toFixed(3)),
    };
  });

  const concat = join(dest, 'voice_segments.ffconcat');
  writeFileSync(concat, `ffconcat version 1.0\n${segmentFiles.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join('\n')}\n`);
  const narration = join(dest, 'narration.mp3');
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concat, '-c:a', 'libmp3lame', '-b:a', '128k', narration]);

  let t = 0;
  const rows = normalized.map((cue) => {
    const start = t;
    const end = t + cue.voice_duration;
    t = end;
    return { ...cue, start, end };
  });
  const groupDurations = new Map();
  for (const row of rows) groupDurations.set(row.image, (groupDurations.get(row.image) || 0) + (row.end - row.start));

  const script = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration'];
  const motion = ['image\tmotion\tmotion_group_duration'];
  const motions = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];
  let currentImage = '';
  let offset = 0;
  for (const [image, groupDuration] of groupDurations.entries()) {
    motion.push([image, motions[motion.length % motions.length], groupDuration.toFixed(3)].join('\t'));
  }
  for (const row of rows) {
    if (row.image !== currentImage) {
      currentImage = row.image;
      offset = 0;
    }
    const groupDuration = groupDurations.get(row.image);
    const move = motions[[...groupDurations.keys()].indexOf(row.image) % motions.length];
    script.push([row.scene, row.start.toFixed(3), row.end.toFixed(3), row.image, move, offset.toFixed(3), groupDuration.toFixed(3), row.narration].join('\t'));
    offset += row.end - row.start;
  }
  const scriptFile = join(dest, 'script_v5.tsv');
  const motionFile = join(dest, 'motion_plan_v5.tsv');
  writeFileSync(scriptFile, `${script.join('\n')}\n`);
  writeFileSync(motionFile, `${motion.join('\n')}\n`);
  writeFileSync(join(dest, 'cue_plan_v5.json'), `${JSON.stringify(rows, null, 2)}\n`);

  run('node', [
    '.agents/skills/shand-static-video/scripts/build_ass_from_script_tsv.js',
    '--script', scriptFile,
    '--output', join(dest, 'subtitles.ass'),
    '--audit', join(dest, 'subtitle_ass_audit_v5.json'),
    '--line-chars', '17',
    '--lead', '0.18',
    '--trail', '0.04',
    '--gap', '0.03',
    '--strict',
  ]);

  const firstImage = rows[0].image;
  const endCardImage = inputs.end_card_image || firstImage;
  const groups = [...groupDurations.entries()].map(([image, d]) => `${image}:${d.toFixed(3)}`);
  groups.push(`${endCardImage}:${endCardSeconds.toFixed(3)}`);
  run('node', [
    '.agents/skills/shand-static-video/scripts/build_still_timeline.js',
    '--audio', `${narration}:1:voice`,
    '--audio', `${inputs.music}:${inputs.bgm_volume || 0.32}:bgm`,
    '--fade', '0.25',
    '--final-fade', '0',
    '--motion-plan', motionFile,
    '--motion-amplitude', String(inputs.motion_amplitude || 0.22),
    '--end-card-title', inputs.title,
    dest,
    ...groups,
  ]);
  patchSubtitleCss(join(dest, 'hyperframes', 'index.html'));

  const video = `${job.slug}-static-v5-titlecard-normal-duration.mp4`;
  run('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${video}`, '--fps', '24'], {
    cwd: join(dest, 'hyperframes'),
    stdio: 'inherit',
  });
  const output = join(dest, video);
  const probe = ffprobe(output);
  const total = Number(probe.format.duration);
  const validation = {
    slug: job.slug,
    title: inputs.title,
    output,
    source: job.source,
    selected_cues: selected.length,
    original_cues: (Array.isArray(allCues) ? allCues : allCues.cues).length,
    selected_chars: rows.reduce((sum, row) => sum + chars(row.narration), 0),
    original_chars: (Array.isArray(allCues) ? allCues : allCues.cues).reduce((sum, cue) => sum + chars(cueText(cue)), 0),
    story_seconds: Number(t.toFixed(3)),
    end_card_seconds: endCardSeconds,
    duration_seconds: Number(total.toFixed(3)),
    ok: total < 180 && probe.streams.some((s) => s.codec_type === 'audio') && probe.streams.some((s) => s.codec_type === 'video'),
    ffprobe: probe,
  };
  writeFileSync(join(dest, 'normal_duration_validation.json'), `${JSON.stringify(validation, null, 2)}\n`);
  return validation;
}

mkdirSync(outRoot, { recursive: true });
const records = jobs.map(renderOne);
writeFileSync(join(outRoot, 'manifest.json'), `${JSON.stringify({ generated_at: new Date().toISOString(), count: records.length, records }, null, 2)}\n`);

const shareRoot = '/Users/baochen10luo/miniserve-share';
if (existsSync(shareRoot)) {
  const link = join(shareRoot, 'memoryark-normal-duration-20260624');
  rmSync(link, { recursive: true, force: true });
  symlinkSync(outRoot, link, 'dir');
}
console.log(JSON.stringify({ outRoot, count: records.length, ok: records.every((r) => r.ok), durations: records.map((r) => [r.slug, r.duration_seconds]) }, null, 2));
