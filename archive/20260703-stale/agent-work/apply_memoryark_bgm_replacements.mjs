import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const run = '20260624-bgm-replaced';
const repoArchive = path.join(root, 'outputs/archive', run);
const uploadRoot = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/publish/upload-ready/v5-titlecard-20260621';
const uploadArchive = path.join(uploadRoot, 'archive', run);
const previewRoot = path.join(root, 'outputs/memoryark-shorts-subtitles-20260624');

const jobs = [
  {
    phase: 'phase01',
    slug: 'memoryark-phase01-mengjuan',
    fixed: 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-mengjuan/copyright-fix-20260623/memoryark-phase01-mengjuan-static-v5-titlecard-jamendo-974305.mp4',
  },
  ...(JSON.parse(fs.readFileSync('outputs/memoryark-copyright-bgm-remix-20260624/manifest.json', 'utf8')).items || []).map((r) => ({
    phase: r.slug.startsWith('memoryark-phase01-') ? 'phase01' : 'phase02',
    slug: r.slug,
    fixed: r.output_video,
  })),
];

function mkdir(p) { fs.mkdirSync(p, { recursive: true }); }
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_name,codec_type,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}
function archive(file, base, archiveBase) {
  if (!fs.existsSync(file)) return null;
  const dest = path.join(archiveBase, path.relative(base, file));
  mkdir(path.dirname(dest));
  if (fs.existsSync(dest)) throw new Error(`archive exists: ${dest}`);
  fs.renameSync(file, dest);
  return dest;
}
function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`missing fixed: ${src}`);
  mkdir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function writeJson(file, value) { fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`); }

const changed = [];

for (const job of jobs) {
  const fixed = path.resolve(root, job.fixed);
  const officialDir = path.join(root, `outputs/memory-ark-${job.phase}-static-v1`, job.slug, 'hyperframes-final-v5-titlecard');
  const official = path.join(officialDir, `${job.slug}-static-v5-titlecard.mp4`);
  archive(official, root, repoArchive);
  copy(fixed, official);

  const validationFile = path.join(officialDir, 'validation_v5_titlecard.json');
  if (fs.existsSync(validationFile)) {
    const old = readJson(validationFile);
    archive(validationFile, root, repoArchive);
    old.generated_at = new Date().toISOString();
    old.revision = `${old.revision || 'static-v5-titlecard'}+bgm-replaced-20260624`;
    old.video = official;
    old.ffprobe = ffprobe(official);
    old.bgm_replacement = { source: fixed };
    writeJson(validationFile, old);
  }

  const previewDir = path.join(previewRoot, job.phase, job.slug);
  for (const name of [`${job.slug}-static-v5-titlecard.mp4`, `${job.slug}-static-v5-titlecard-shorts-subtitles.mp4`]) {
    const target = path.join(previewDir, name);
    if (!fs.existsSync(target)) continue;
    archive(target, root, repoArchive);
    copy(fixed, target);
  }

  if (job.phase === 'phase02') {
    const up = path.join(uploadRoot, job.slug, `${job.slug}-static-v5-titlecard.mp4`);
    archive(up, uploadRoot, uploadArchive);
    copy(fixed, up);
    const v = path.join(uploadRoot, job.slug, 'validation_v5_titlecard.json');
    if (fs.existsSync(v)) {
      const old = readJson(v);
      archive(v, uploadRoot, uploadArchive);
      old.generated_at = new Date().toISOString();
      old.revision = `${old.revision || 'static-v5-titlecard'}+bgm-replaced-20260624`;
      old.video = up;
      old.ffprobe = ffprobe(up);
      old.bgm_replacement = { source: fixed };
      writeJson(v, old);
    }
  }

  changed.push({ phase: job.phase, slug: job.slug, fixed, duration: Number(ffprobe(official).format.duration), sha256: sha256(official) });
}

for (const file of ['upload_plan.json', 'batch_metadata.json', 'upload_manifest.csv']) {
  const p = path.join(uploadRoot, file);
  if (fs.existsSync(p)) archive(p, uploadRoot, uploadArchive);
}

const bySlug = new Map(changed.filter((x) => x.phase === 'phase02').map((x) => [x.slug, x]));
const planFile = path.join(uploadRoot, 'upload_plan.json');
const plan = readJson(path.join(uploadArchive, 'upload_plan.json'));
for (const item of plan.items || []) {
  const next = bySlug.get(item.slug);
  if (next) { item.duration_seconds = next.duration; item.sha256 = next.sha256; }
}
writeJson(planFile, plan);

const meta = readJson(path.join(uploadArchive, 'batch_metadata.json'));
for (const item of meta.items || []) {
  const next = bySlug.get(item.slug);
  if (next) { item.duration_seconds = next.duration; item.sha256 = next.sha256; }
}
meta.updated_at = new Date().toISOString();
meta.notes = [...(meta.notes || []), { note: 'BGM replacement MP4s applied; old files archived under archive/20260624-bgm-replaced.' }];
writeJson(path.join(uploadRoot, 'batch_metadata.json'), meta);

const lines = fs.readFileSync(path.join(uploadArchive, 'upload_manifest.csv'), 'utf8').trimEnd().split('\n');
const headers = lines[0].split(',');
const durationIndex = headers.indexOf('duration_seconds');
const shaIndex = headers.indexOf('sha256');
const rows = lines.slice(1).map((line) => {
  const cells = line.split(',');
  const next = bySlug.get(cells[0]);
  if (next) { cells[durationIndex] = String(next.duration); cells[shaIndex] = next.sha256; }
  return cells.join(',');
});
fs.writeFileSync(path.join(uploadRoot, 'upload_manifest.csv'), `${lines[0]}\n${rows.join('\n')}\n`);

writeJson(path.join(repoArchive, 'replacement_summary.json'), { generated_at: new Date().toISOString(), changed });
writeJson(path.join(uploadArchive, 'replacement_summary.json'), { generated_at: new Date().toISOString(), changed: changed.filter((x) => x.phase === 'phase02') });
console.log(JSON.stringify({ changed }, null, 2));
