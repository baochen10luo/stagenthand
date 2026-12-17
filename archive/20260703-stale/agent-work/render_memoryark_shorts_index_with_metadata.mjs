import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const previewRoot = path.join(root, 'outputs/memoryark-shorts-subtitles-20260624');
const phase02UploadRoot = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/publish/upload-ready/v5-titlecard-20260621';

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function metadataPath(rec) {
  if (rec.phase === 'phase01') return path.join(rec.source, 'youtube_metadata.json');
  return path.join(phase02UploadRoot, rec.slug, 'youtube_metadata.json');
}

function descriptionPath(rec) {
  if (rec.phase === 'phase01') return path.join(rec.source, 'youtube_description.txt');
  return path.join(phase02UploadRoot, rec.slug, 'youtube_description.txt');
}

function metadataFor(rec) {
  const metaFile = metadataPath(rec);
  const descFile = descriptionPath(rec);
  if (!fs.existsSync(metaFile)) return null;
  const meta = readJson(metaFile);
  const description = fs.existsSync(descFile) ? fs.readFileSync(descFile, 'utf8') : meta.description;
  return { ...meta, description, metaFile, descFile: fs.existsSync(descFile) ? descFile : null };
}

function rel(file) {
  return path.relative(previewRoot, file);
}

const manifest = readJson(path.join(previewRoot, 'manifest.json'));
const records = manifest.records;
const exclusions = new Map(readJson(path.join(root, 'outputs/memoryark-operation-exclusions.json')).items.map((item) => [item.slug, item]));
let okCount = 0;

const cards = records.map((rec) => {
  const meta = metadataFor(rec);
  const exclusion = exclusions.get(rec.slug);
  if (meta) okCount++;
  const duration = Number(rec.ffprobe?.format?.duration || 0).toFixed(1);
  const video = rel(rec.output);
  const title = meta?.title || rec.title;
  const tags = (meta?.tags || []).map((tag) => `<span>${esc(tag)}</span>`).join('');
  const desc = meta?.description || 'No youtube_metadata.json found for this item.';
  const statusClass = meta ? 'ok' : 'missing';
  const statusText = meta ? 'metadata ok' : 'metadata missing';
  const operationBadge = exclusion ? `<b class="excluded">${esc(exclusion.label)} · excluded</b>` : '';
  const visibility = meta?.visibility || 'n/a';
  const kids = meta ? String(meta.made_for_kids) : 'n/a';

  return `<article>
      <header>
        <h2>${esc(rec.title)}</h2>
        <div class="row">
          <span>${esc(rec.phase)}</span>
          <span>${esc(duration)}s</span>
          <span>${esc(rec.slug)}</span>
          <b class="${statusClass}">${statusText}</b>
          ${operationBadge}
        </div>
      </header>
      <video controls playsinline preload="metadata" src="${esc(video)}"></video>
      <p class="links"><a href="${esc(video)}">open mp4</a></p>
      <section class="yt">
        <h3>YouTube metadata</h3>
        <dl>
          <dt>Title</dt><dd>${esc(title)}</dd>
          <dt>Visibility</dt><dd>${esc(visibility)}</dd>
          <dt>Made for kids</dt><dd>${esc(kids)}</dd>
          <dt>Category</dt><dd>${esc(meta?.category || 'n/a')}</dd>
        </dl>
        <div class="tags">${tags || '<span>n/a</span>'}</div>
        <details>
          <summary>Description</summary>
          <pre>${esc(desc)}</pre>
        </details>
      </section>
    </article>`;
}).join('\n');

const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MemoryArk Shorts Subtitle Review</title>
  <style>
    body { margin: 0; background: #10110f; color: #f7f1e6; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1440px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 24px; margin: 0 0 8px; }
    .meta { margin: 0 0 20px; color: #c9c0b2; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 18px; }
    article { border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 12px; background: rgba(255,255,255,.04); }
    h2 { font-size: 17px; margin: 0 0 8px; line-height: 1.35; }
    h3 { font-size: 13px; margin: 12px 0 8px; color: #f2d28a; }
    .row { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 10px; color: #c9c0b2; font-size: 12px; }
    .row span, .row b, .tags span { border: 1px solid rgba(255,255,255,.14); border-radius: 999px; padding: 3px 8px; font-weight: 500; }
    .ok { color: #9be7a7; }
    .missing { color: #ffb5a7; }
    .excluded { color: #ffd166; border-color: rgba(255,209,102,.38) !important; }
    video { width: 100%; background: #000; display: block; aspect-ratio: 9 / 16; }
    a { color: #f4d58a; }
    .links { margin: 8px 0 0; }
    dl { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 6px 10px; margin: 0; font-size: 13px; }
    dt { color: #a9a092; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; font-size: 12px; }
    details { border-top: 1px solid rgba(255,255,255,.12); padding-top: 8px; }
    summary { cursor: pointer; color: #f4d58a; font-size: 13px; }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; color: #ddd2c2; font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; margin: 8px 0 0; max-height: 320px; overflow: auto; }
  </style>
</head>
<body><main>
  <h1>MemoryArk Shorts Subtitle Review</h1>
  <p class="meta">${records.length} videos · ${okCount} metadata ready · subtitles at bottom 360px, left/right 64px</p>
  <section class="grid">${cards}</section>
</main></body></html>
`;

fs.writeFileSync(path.join(previewRoot, 'index.html'), html);
console.log(JSON.stringify({ index: path.join(previewRoot, 'index.html'), records: records.length, metadataReady: okCount }, null, 2));
