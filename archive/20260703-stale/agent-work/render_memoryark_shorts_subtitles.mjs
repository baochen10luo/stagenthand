import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { execFileSync, spawnSync, spawn } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const outRoot = join(root, 'outputs/memoryark-shorts-subtitles-20260624');
const concurrency = Number(process.env.CONCURRENCY || 4);
const subtitleCss = {
  left: '64px',
  right: '64px',
  bottom: '360px',
  fontSize: '46px',
};

const phase01 = [
  'memoryark-phase01-chen-xiujuan',
  'memoryark-phase01-gu-shimu',
  'memoryark-phase01-jia-xiaoling',
  'memoryark-phase01-joan',
  'memoryark-phase01-lian-mingyao',
  'memoryark-phase01-mengjuan',
  'memoryark-phase01-peng-yuting',
  'memoryark-phase01-wang-guixin',
  'memoryark-phase01-wu-huimei',
  'memoryark-phase01-xie-shuru',
  'memoryark-phase01-yin-grandpa',
  'memoryark-phase01-zeng-yueman',
  'memoryark-phase01-zhuang-yongxin',
].map((slug) => ({
  phase: 'phase01',
  slug,
  source: join(root, 'outputs/memory-ark-phase01-static-v1', slug, 'hyperframes-final-v5-titlecard'),
  video: `${slug}-static-v5-titlecard-shorts-subtitles.mp4`,
}));

const phase02 = [
  ['memoryark-amy-rose-dance', 'hyperframes-final-jiangzicui-style-v5-duration'],
  ['memoryark-bloodline-jianghu', 'hyperframes-final-v5-titlecard'],
  ['memoryark-cody-life-miracle', 'hyperframes-final-v5-titlecard'],
  ['memoryark-digital-navigator', 'hyperframes-final-v5-titlecard'],
  ['memoryark-golden-age-adventure', 'hyperframes-final-v5-titlecard'],
  ['memoryark-grace-ai-spectrum', 'hyperframes-final-v5-titlecard'],
  ['memoryark-jiangzicui-childhood', 'hyperframes-final-v5-titlecard'],
  ['memoryark-lost-oasis-promise', 'hyperframes-final-v5-titlecard'],
  ['memoryark-nursing-warm-light', 'hyperframes-final-v5-titlecard'],
  ['memoryark-rise-and-pray', 'hyperframes-final-v5-titlecard'],
  ['memoryark-starlight-xingrong', 'hyperframes-final-v5-titlecard'],
  ['memoryark-wall-sakura-flavor', 'hyperframes-final-v5-titlecard'],
].map(([slug, dir]) => ({
  phase: 'phase02',
  slug,
  source: join(root, 'outputs/memory-ark-phase02-static-v1', slug, dir),
  video: `${slug}-static-v5-titlecard-shorts-subtitles.mp4`,
}));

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

function runAsync(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd || root,
      stdio: options.stdio || 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} failed with code ${code}`));
    });
  });
}

function ffprobe(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}

function patchSubtitleCss(file) {
  let html = readFileSync(file, 'utf8');
  html = html
    .replace(/left:\s*48px;/u, `left: ${subtitleCss.left};`)
    .replace(/right:\s*48px;/u, `right: ${subtitleCss.right};`)
    .replace(/bottom:\s*92px;/u, `bottom: ${subtitleCss.bottom};`)
    .replace(/font-size:\s*48px;/u, `font-size: ${subtitleCss.fontSize};`);
  writeFileSync(file, html);
}

function titleFor(dir, slug) {
  for (const file of ['validation_v5_titlecard.json', 'memoryark_static_v5_render_inputs.json']) {
    const p = join(dir, file);
    if (!existsSync(p)) continue;
    try {
      const data = JSON.parse(readFileSync(p, 'utf8'));
      if (data.title) return data.title;
      if (data.render_inputs?.title) return data.render_inputs.title;
    } catch {}
  }
  return slug;
}

async function renderOne(item) {
  if (!existsSync(join(item.source, 'hyperframes', 'index.html'))) {
    throw new Error(`missing hyperframes source: ${item.source}`);
  }
  const dest = join(outRoot, item.phase, item.slug);
  mkdirSync(dirname(dest), { recursive: true });
  if (!existsSync(dest)) cpSync(item.source, dest, { recursive: true });
  patchSubtitleCss(join(dest, 'hyperframes', 'index.html'));

  const output = join(dest, item.video);
  let probe = null;
  if (existsSync(output)) {
    try {
      probe = ffprobe(output);
    } catch {
      rmSync(output, { force: true });
    }
  }
  if (!probe) {
    await runAsync('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${item.video}`, '--fps', '24'], {
      cwd: join(dest, 'hyperframes'),
      stdio: 'inherit',
    });
    probe = ffprobe(output);
  }
  const title = titleFor(dest, item.slug);
  const record = {
    phase: item.phase,
    slug: item.slug,
    title,
    source: item.source,
    output,
    subtitle_css: subtitleCss,
    ffprobe: probe,
  };
  writeFileSync(join(dest, 'shorts_subtitle_validation.json'), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

function htmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function writeIndex(records) {
  const cards = records.map((r) => {
    const rel = `${r.phase}/${r.slug}/${basename(r.output)}`;
    const duration = Number(r.ffprobe.format.duration || 0).toFixed(1);
    return `<article>
      <h2>${htmlEscape(r.title)}</h2>
      <p>${htmlEscape(r.phase)} · ${duration}s · ${htmlEscape(r.slug)}</p>
      <video controls playsinline preload="metadata" src="${htmlEscape(rel)}"></video>
      <p><a href="${htmlEscape(rel)}">open mp4</a></p>
    </article>`;
  }).join('\n');
  writeFileSync(join(outRoot, 'index.html'), `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MemoryArk Shorts Subtitle Review</title>
  <style>
    body { margin: 0; background: #11140f; color: #f7f1e6; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1320px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 24px; margin: 0 0 8px; }
    .meta { margin: 0 0 20px; color: #c9c0b2; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 18px; }
    article { border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 12px; background: rgba(255,255,255,.04); }
    h2 { font-size: 17px; margin: 0 0 6px; line-height: 1.35; }
    p { color: #c9c0b2; margin: 0 0 10px; }
    video { width: 100%; background: #000; display: block; }
    a { color: #f4d58a; }
  </style>
</head>
<body><main>
  <h1>MemoryArk Shorts Subtitle Review</h1>
  <p class="meta">${records.length} videos · subtitles at bottom ${subtitleCss.bottom}, left/right ${subtitleCss.left}</p>
  <section class="grid">${cards}</section>
</main></body></html>
`);
}

mkdirSync(outRoot, { recursive: true });
const items = [...phase01, ...phase02];
const records = [];
for (let i = 0; i < items.length; i += Math.max(1, concurrency)) {
  const batch = items.slice(i, i + Math.max(1, concurrency));
  const results = await Promise.all(batch.map(async (item) => {
    console.log(`render ${item.phase}/${item.slug}`);
    return renderOne(item);
  }));
  records.push(...results);
}
writeFileSync(join(outRoot, 'manifest.json'), `${JSON.stringify({ generated_at: new Date().toISOString(), count: records.length, records }, null, 2)}\n`);
writeIndex(records);

const shareRoot = '/Users/baochen10luo/miniserve-share';
if (existsSync(shareRoot)) {
  const link = join(shareRoot, 'memoryark-shorts-subtitles-20260624');
  rmSync(link, { recursive: true, force: true });
  symlinkSync(outRoot, link, 'dir');
}

console.log(JSON.stringify({
  outRoot,
  count: records.length,
  index: join(outRoot, 'index.html'),
  miniserve: 'http://127.0.0.1:38080/memoryark-shorts-subtitles-20260624/index.html',
}, null, 2));
