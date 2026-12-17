import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const repo = process.cwd();
const batch = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/publish/upload-ready/v5-titlecard-20260621';
const archiveRoot = path.join(batch, 'archive/20260624-normal-duration-replaced');
const normalRoot = path.join(repo, 'outputs/memoryark-normal-duration-20260624/phase02');
const slugs = [
  'memoryark-digital-navigator',
  'memoryark-wall-sakura-flavor',
  'memoryark-golden-age-adventure',
];

function mkdir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function archive(file) {
  if (!fs.existsSync(file)) return;
  const dest = path.join(archiveRoot, path.relative(batch, file));
  mkdir(path.dirname(dest));
  if (fs.existsSync(dest)) throw new Error(`archive exists: ${dest}`);
  fs.renameSync(file, dest);
}

function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`missing source: ${src}`);
  mkdir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function json(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_name,codec_type,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}

function updateLine(line, updates) {
  const cells = line.split(',');
  const headers = updates.headers;
  for (const [key, value] of Object.entries(updates.values)) {
    const i = headers.indexOf(key);
    if (i >= 0) cells[i] = String(value);
  }
  return cells.join(',');
}

const changed = [];
const info = new Map();

for (const slug of slugs) {
  const dir = path.join(batch, slug);
  const normal = json(path.join(normalRoot, slug, 'normal_duration_validation.json'));
  const src = path.join(normalRoot, slug, `${slug}-static-v5-titlecard-normal-duration.mp4`);
  const mp4 = path.join(dir, `${slug}-static-v5-titlecard.mp4`);

  for (const file of [mp4, path.join(dir, 'validation_v5_titlecard.json'), path.join(dir, 'duration_gate_v5.json')]) archive(file);
  copy(src, mp4);

  const probe = ffprobe(mp4);
  const hash = sha256(mp4);
  const duration = Number(probe.format.duration);
  const gate = {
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
  writeJson(path.join(dir, 'duration_gate_v5.json'), gate);
  writeJson(path.join(dir, 'validation_v5_titlecard.json'), {
    version: 'static-v5-titlecard',
    revision: 'normal-duration-20260624',
    status: normal.ok ? 'pass' : 'fail',
    generated_at: new Date().toISOString(),
    slug,
    title: normal.title,
    video: mp4,
    ffprobe: probe,
    duration_gate: gate,
    source_normal_duration: normal.output,
  });
  info.set(slug, { duration, hash });
  changed.push({ slug, mp4, duration, sha256: hash });
}

for (const file of ['upload_plan.json', 'batch_metadata.json', 'upload_manifest.csv']) archive(path.join(batch, file));

const plan = json(path.join(archiveRoot, 'upload_plan.json'));
for (const item of plan.items || []) {
  const next = info.get(item.slug);
  if (next) {
    item.duration_seconds = next.duration;
    item.sha256 = next.hash;
  }
}
writeJson(path.join(batch, 'upload_plan.json'), plan);

const meta = json(path.join(archiveRoot, 'batch_metadata.json'));
for (const item of meta.items || []) {
  const next = info.get(item.slug);
  if (next) {
    item.duration_seconds = next.duration;
    item.sha256 = next.hash;
  }
}
meta.updated_at = new Date().toISOString();
meta.notes = [...(meta.notes || []), { note: 'Three normal-duration replacements applied; old files archived under archive/20260624-normal-duration-replaced.' }];
writeJson(path.join(batch, 'batch_metadata.json'), meta);

const csv = fs.readFileSync(path.join(archiveRoot, 'upload_manifest.csv'), 'utf8').trimEnd().split('\n');
const headers = csv[0].split(',');
const rows = csv.slice(1).map((line) => {
  const slug = line.split(',')[0];
  const next = info.get(slug);
  return next ? updateLine(line, { headers, values: { duration_seconds: next.duration, sha256: next.hash } }) : line;
});
fs.writeFileSync(path.join(batch, 'upload_manifest.csv'), `${csv[0]}\n${rows.join('\n')}\n`);

writeJson(path.join(archiveRoot, 'replacement_summary.json'), {
  generated_at: new Date().toISOString(),
  changed,
});

console.log(JSON.stringify({ archiveRoot, changed }, null, 2));
