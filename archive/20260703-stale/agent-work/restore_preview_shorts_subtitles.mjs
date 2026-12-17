import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const previewRoot = path.join(root, 'outputs/memoryark-shorts-subtitles-20260624');
const archiveRoot = path.join(root, 'outputs/archive/20260624-preview-shorts-restored');

const normal = [
  ['phase02', 'memoryark-digital-navigator'],
  ['phase02', 'memoryark-wall-sakura-flavor'],
  ['phase02', 'memoryark-golden-age-adventure'],
  ['phase01', 'memoryark-phase01-wu-huimei'],
  ['phase01', 'memoryark-phase01-xie-shuru'],
  ['phase01', 'memoryark-phase01-zeng-yueman'],
  ['phase01', 'memoryark-phase01-zhuang-yongxin'],
];
const bgm = [
  ['phase01', 'memoryark-phase01-mengjuan'],
  ['phase01', 'memoryark-phase01-gu-shimu'],
  ['phase01', 'memoryark-phase01-jia-xiaoling'],
  ['phase02', 'memoryark-grace-ai-spectrum'],
  ['phase02', 'memoryark-lost-oasis-promise'],
];

function mkdir(p) { fs.mkdirSync(p, { recursive: true }); }
function archive(file) {
  if (!fs.existsSync(file)) return;
  const dest = path.join(archiveRoot, path.relative(root, file));
  mkdir(path.dirname(dest));
  if (!fs.existsSync(dest)) fs.renameSync(file, dest);
}
function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error(`missing source: ${src}`);
  mkdir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}
function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}
function target(phase, slug, suffix = 'shorts-subtitles') {
  return path.join(previewRoot, phase, slug, `${slug}-static-v5-titlecard-${suffix}.mp4`);
}
function canonical(phase, slug) {
  return path.join(previewRoot, phase, slug, `${slug}-static-v5-titlecard.mp4`);
}
function official(phase, slug) {
  return path.join(root, `outputs/memory-ark-${phase}-static-v1`, slug, 'hyperframes-final-v5-titlecard', `${slug}-static-v5-titlecard.mp4`);
}

const changed = [];
for (const [phase, slug] of normal) {
  const src = path.join(root, 'outputs/memoryark-normal-duration-20260624', phase, slug, `${slug}-static-v5-titlecard-normal-duration.mp4`);
  for (const dest of [target(phase, slug), canonical(phase, slug)]) {
    archive(dest);
    copy(src, dest);
  }
  changed.push({ phase, slug, mode: 'copy-normal-duration', output: target(phase, slug), ffprobe: ffprobe(target(phase, slug)) });
}

for (const [phase, slug] of bgm) {
  const visual = path.join(root, 'outputs/archive/20260624-bgm-replaced/outputs/memoryark-shorts-subtitles-20260624', phase, slug, `${slug}-static-v5-titlecard-shorts-subtitles.mp4`);
  const audio = official(phase, slug);
  for (const dest of [target(phase, slug), canonical(phase, slug)]) {
    archive(dest);
    mkdir(path.dirname(dest));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', visual, '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy', '-shortest', dest]);
  }
  changed.push({ phase, slug, mode: 'shorts-video+fixed-audio', output: target(phase, slug), ffprobe: ffprobe(target(phase, slug)) });
}

const manifestFile = path.join(previewRoot, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
for (const rec of manifest.records) {
  const hit = changed.find((x) => x.slug === rec.slug);
  if (!hit) continue;
  rec.output = hit.output;
  rec.ffprobe = hit.ffprobe;
  rec.preview_restore = { mode: hit.mode, restored_at: new Date().toISOString() };
}
manifest.generated_at = new Date().toISOString();
fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
fs.writeFileSync(path.join(archiveRoot, 'replacement_summary.json'), `${JSON.stringify({ generated_at: new Date().toISOString(), changed }, null, 2)}\n`);
console.log(JSON.stringify({ changed: changed.map(({ phase, slug, mode }) => ({ phase, slug, mode })) }, null, 2));
