import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const run = '20260624-normal-duration-replaced';
const archiveRoot = path.join(root, 'outputs/archive', run);
const normalRoot = path.join(root, 'outputs/memoryark-normal-duration-20260624');
const shortsRoot = path.join(root, 'outputs/memoryark-shorts-subtitles-20260624');

const jobs = [
  ['phase02', 'memoryark-digital-navigator'],
  ['phase02', 'memoryark-wall-sakura-flavor'],
  ['phase02', 'memoryark-golden-age-adventure'],
  ['phase01', 'memoryark-phase01-wu-huimei'],
  ['phase01', 'memoryark-phase01-xie-shuru'],
  ['phase01', 'memoryark-phase01-zeng-yueman'],
  ['phase01', 'memoryark-phase01-zhuang-yongxin'],
];

function mkdir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function archive(file) {
  if (!fs.existsSync(file)) return null;
  const rel = path.relative(root, file);
  const dest = path.join(archiveRoot, rel);
  mkdir(path.dirname(dest));
  if (fs.existsSync(dest)) throw new Error(`archive exists: ${dest}`);
  fs.renameSync(file, dest);
  return dest;
}

function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`missing source: ${src}`);
  mkdir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_name,codec_type,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}

function updateValidation(dir, slug, normal) {
  const validationFile = path.join(dir, 'validation_v5_titlecard.json');
  const gateFile = path.join(dir, 'duration_gate_v5.json');
  archive(validationFile);
  archive(gateFile);

  const video = path.join(dir, `${slug}-static-v5-titlecard.mp4`);
  const durationGate = {
    target_seconds: [0, 180],
    story_seconds: normal.story_seconds,
    total_seconds: normal.duration_seconds,
    selected_cues: normal.selected_cues,
    original_cues: normal.original_cues,
    selected_chars: normal.selected_chars,
    original_chars: normal.original_chars,
    status: normal.ok ? 'pass' : 'fail',
    note: 'normal-duration rebuild; no forced 150s floor',
  };
  writeJson(gateFile, durationGate);
  writeJson(validationFile, {
    version: 'static-v5-titlecard',
    revision: 'normal-duration-20260624',
    status: normal.ok ? 'pass' : 'fail',
    generated_at: new Date().toISOString(),
    slug,
    title: normal.title,
    video,
    ffprobe: ffprobe(video),
    duration_gate: durationGate,
    source_normal_duration: normal.output,
  });
}

const changed = [];
for (const [phase, slug] of jobs) {
  const normalDir = path.join(normalRoot, phase, slug);
  const normal = readJson(path.join(normalDir, 'normal_duration_validation.json'));
  const normalMp4 = path.join(normalDir, `${slug}-static-v5-titlecard-normal-duration.mp4`);

  const officialDir = path.join(root, `outputs/memory-ark-${phase}-static-v1`, slug, 'hyperframes-final-v5-titlecard');
  const officialMp4 = path.join(officialDir, `${slug}-static-v5-titlecard.mp4`);
  changed.push({ file: officialMp4, archived: archive(officialMp4) });
  copy(normalMp4, officialMp4);
  updateValidation(officialDir, slug, normal);

  const shortsDir = path.join(shortsRoot, phase, slug);
  for (const name of [
    `${slug}-static-v5-titlecard.mp4`,
    `${slug}-static-v5-titlecard-shorts-subtitles.mp4`,
  ]) {
    const target = path.join(shortsDir, name);
    if (!fs.existsSync(target)) continue;
    changed.push({ file: target, archived: archive(target) });
    copy(normalMp4, target);
  }
}

const manifestFile = path.join(shortsRoot, 'manifest.json');
if (fs.existsSync(manifestFile)) {
  archive(manifestFile);
  const manifest = readJson(path.join(archiveRoot, path.relative(root, manifestFile)));
  for (const rec of manifest.records || []) {
    const normalFile = path.join(normalRoot, rec.phase || '', rec.slug || '', 'normal_duration_validation.json');
    if (!fs.existsSync(normalFile)) continue;
    const normal = readJson(normalFile);
    rec.output = path.join(shortsRoot, rec.phase, rec.slug, `${rec.slug}-static-v5-titlecard-shorts-subtitles.mp4`);
    rec.ffprobe = ffprobe(rec.output);
    rec.normal_duration = {
      source: normal.output,
      selected_cues: normal.selected_cues,
      original_cues: normal.original_cues,
      duration_seconds: normal.duration_seconds,
    };
  }
  manifest.generated_at = new Date().toISOString();
  writeJson(manifestFile, manifest);
}

writeJson(path.join(archiveRoot, 'replacement_summary.json'), {
  generated_at: new Date().toISOString(),
  archiveRoot,
  normalRoot,
  changed,
});

console.log(JSON.stringify({ archiveRoot, changed: changed.length }, null, 2));
