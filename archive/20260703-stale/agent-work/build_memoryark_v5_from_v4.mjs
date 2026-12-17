import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const targetRange = [150, 180];
const targetStorySeconds = 160;
const endCardSeconds = 3;
const pauseSeconds = 0;
const motionCycle = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];

const stories = [
  {
    slug: 'memoryark-grandma-scam',
    title: '阿嬤與金光黨',
    dir: 'outputs/memory-ark-static-review-batch/memoryark-grandma-scam',
  },
  {
    slug: 'memoryark-jiangzicui-childhood',
    title: '麗蓉的江子翠童年回憶錄',
    dir: 'outputs/memory-ark-static-review-batch/memoryark-jiangzicui-childhood',
  },
  {
    slug: 'memoryark-love-password-joan',
    title: '愛的密碼',
    dir: 'outputs/memory-ark-static-review-batch/memoryark-love-password-joan',
  },
  {
    slug: 'memoryark-pingtung-to-taipei',
    title: '一個屏東囝仔的故事',
    dir: 'outputs/memory-ark-static-review-batch/memoryark-pingtung-to-taipei',
  },
  {
    slug: 'memoryark-wall-sakura-flavor',
    title: '圍牆內的櫻花滋味',
    dir: 'outputs/memory-ark-static-review-batch/memoryark-wall-sakura-flavor',
    skipTextIncludes: ['圍牆內的櫻花滋味每天清晨'],
  },
];

const includeAmyInGallery = {
  slug: 'memoryark-amy-rose-dance',
  title: '艾米的玫瑰舞步',
  out: 'outputs/memory-ark-phase02-static-v1/memoryark-amy-rose-dance/hyperframes-final-jiangzicui-style-v5-duration',
  video: 'memoryark-amy-rose-dance-static-v5-duration-titlecard.mp4',
  endCard: 'memoryark-amy-rose-dance-static-v5-duration-titlecard-endcard.jpg',
  validation: 'validation_v5_titlecard.json',
};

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

function ffprobeDuration(file) {
  return Number(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ], { encoding: 'utf8' }).trim());
}

function ffprobeJSON(file) {
  return JSON.parse(execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json',
    file,
  ], { encoding: 'utf8' }));
}

function parseTSV(file) {
  const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  const header = lines[0].split('\t');
  const indexOf = (name) => {
    const idx = header.indexOf(name);
    if (idx < 0) throw new Error(`${file} missing ${name}`);
    return idx;
  };
  const startIdx = indexOf('start');
  const endIdx = indexOf('end');
  const imageIdx = indexOf('image');
  const textIdx = header.indexOf('narration') >= 0 ? header.indexOf('narration') : indexOf('subtitle');
  return lines.slice(1).map((line, i) => {
    const parts = line.split('\t');
    return {
      originalScene: Number(parts[0]) || i + 1,
      start: Number(parts[startIdx]),
      end: Number(parts[endIdx]),
      image: parts[imageIdx],
      text: parts.slice(textIdx).join('\t').trim(),
      sourceIndex: i + 1,
    };
  }).filter((row) => row.image && row.text && Number.isFinite(row.start) && Number.isFinite(row.end));
}

function readJSON(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function textKey(text) {
  return String(text).replace(/\s+/g, '').trim();
}

function buildVoiceCache(dirs, voiceId) {
  const cache = new Map();
  for (const dir of dirs) {
    const voiceDir = join(root, dir, 'voice_segments');
    if (!existsSync(voiceDir)) continue;
    for (const file of readdirSync(voiceDir)) {
      if (!file.endsWith('.mp3.txt')) continue;
      if (!file.includes(`_${voiceId}.mp3.txt`)) continue;
      const text = readFileSync(join(voiceDir, file), 'utf8').trim();
      const mp3 = join(voiceDir, file.replace(/\.txt$/, ''));
      if (text && existsSync(mp3)) cache.set(textKey(text), mp3);
    }
  }
  return cache;
}

function selectRows(rows, story) {
  const usable = rows.filter((row) => !(story.skipTextIncludes || []).some((needle) => row.text.includes(needle)));
  const groups = [];
  for (const row of usable) {
    const last = groups[groups.length - 1];
    const duration = row.end - row.start;
    const enriched = { ...row, oldDuration: duration, groupIndex: groups.length };
    if (last && last.image === row.image) last.rows.push(enriched);
    else groups.push({ image: row.image, rows: [enriched] });
  }
  const oldTotal = groups.reduce((sum, group) => sum + group.rows.reduce((inner, row) => inner + row.oldDuration, 0), 0);
  const selected = new Set();
  const required = new Set();
  for (const group of groups) {
    const groupOld = group.rows.reduce((sum, row) => sum + row.oldDuration, 0);
    const target = Math.max(4, groupOld * (targetStorySeconds / oldTotal));
    const avg = groupOld / group.rows.length;
    const count = Math.max(1, Math.min(group.rows.length, Math.round(target / Math.max(2.5, avg))));
    const chosen = new Set();
    for (let i = 0; i < count; i += 1) {
      chosen.add(Math.round((i * (group.rows.length - 1)) / Math.max(1, count - 1)));
    }
    chosen.add(0);
    chosen.add(group.rows.length - 1);
    for (const idx of chosen) {
      const key = group.rows[idx].sourceIndex;
      selected.add(key);
      if (idx === 0 || idx === group.rows.length - 1) required.add(key);
    }
  }

  let selectedRows = usable.filter((row) => selected.has(row.sourceIndex));
  let total = selectedRows.reduce((sum, row) => sum + (row.end - row.start), 0);
  const unselected = usable.filter((row) => !selected.has(row.sourceIndex));
  while (total < targetStorySeconds - 5 && unselected.length > 0) {
    const candidate = unselected.splice(0, 1)[0];
    selected.add(candidate.sourceIndex);
    total += candidate.end - candidate.start;
  }
  selectedRows = usable.filter((row) => selected.has(row.sourceIndex));
  total = selectedRows.reduce((sum, row) => sum + (row.end - row.start), 0);
  if (total > targetStorySeconds + 10) {
    const removable = selectedRows
      .filter((row) => !required.has(row.sourceIndex))
      .sort((a, b) => (b.end - b.start) - (a.end - a.start));
    for (const row of removable) {
      if (total <= targetStorySeconds + 5) break;
      selected.delete(row.sourceIndex);
      total -= row.end - row.start;
    }
  }
  return usable.filter((row) => selected.has(row.sourceIndex));
}

function writeConcat(file, files) {
  writeFileSync(file, `${files.map((item) => `file '${item.replaceAll("'", "'\\''")}'`).join('\n')}\n`);
}

function buildOne(story) {
  const baseDir = join(root, story.dir);
  const v4Manifest = join(baseDir, 'hyperframes-final-jiangzicui-style-v4-subtitles', 'memoryark_static_v4_render_inputs.json');
  const manifest = readJSON(v4Manifest);
  const scriptFile = resolve(root, manifest.subtitle_source || join(story.dir, 'script.tsv'));
  const rows = parseTSV(scriptFile);
  const voiceSelection = readJSON(join(baseDir, 'voice_selection.json'));
  const voiceId = voiceSelection.voice_id;
  const sourceDirs = Array.from(new Set([
    story.dir,
    manifest.source || '',
    dirname(scriptFile),
  ].filter(Boolean).map((item) => item.startsWith('/') ? item.slice(root.length + 1) : item)));
  const voiceCache = buildVoiceCache(sourceDirs, voiceId);
  const selected = selectRows(rows, story);
  const out = join(baseDir, 'hyperframes-final-jiangzicui-style-v5-duration-titlecard');
  mkdirSync(out, { recursive: true });
  const voiceDir = join(out, 'voice_segments');
  rmSync(voiceDir, { recursive: true, force: true });
  mkdirSync(voiceDir, { recursive: true });

  const segmentFiles = [];
  const timelineRows = [];
  let t = 0;
  for (let i = 0; i < selected.length; i += 1) {
    const row = selected[i];
    const cached = voiceCache.get(textKey(row.text));
    if (!cached) throw new Error(`${story.slug} missing voice cache for row ${row.sourceIndex}: ${row.text}`);
    const name = `voice_${String(i + 1).padStart(3, '0')}_${voiceId}.mp3`;
    const target = join(voiceDir, name);
    copyFileSync(cached, target);
    writeFileSync(`${target}.txt`, row.text);
    segmentFiles.push(target);
    const dur = ffprobeDuration(target);
    timelineRows.push({
      scene: i + 1,
      start: t,
      end: t + dur + pauseSeconds,
      image: row.image,
      narration: row.text,
      sourceIndex: row.sourceIndex,
    });
    t += dur + pauseSeconds;
  }

  const concatFile = join(out, 'voice_segments_v5.ffconcat');
  writeConcat(concatFile, segmentFiles);
  const voice = join(out, `narration_xai_${voiceId}_v5.mp3`);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatFile, '-c', 'copy', voice]);

  const groupDurations = new Map();
  for (const row of timelineRows) {
    groupDurations.set(row.image, (groupDurations.get(row.image) || 0) + (row.end - row.start));
  }
  let currentImage = '';
  let motionOffset = 0;
  const scriptLines = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tsource_index\tnarration'];
  for (const row of timelineRows) {
    if (row.image !== currentImage) {
      currentImage = row.image;
      motionOffset = 0;
    }
    const imageNo = Array.from(groupDurations.keys()).indexOf(row.image);
    const motion = motionCycle[Math.max(0, imageNo) % motionCycle.length];
    const groupDuration = groupDurations.get(row.image) || (row.end - row.start);
    scriptLines.push([
      row.scene,
      row.start.toFixed(3),
      row.end.toFixed(3),
      row.image,
      motion,
      motionOffset.toFixed(3),
      groupDuration.toFixed(3),
      row.sourceIndex,
      row.narration,
    ].join('\t'));
    motionOffset += row.end - row.start;
  }
  const scriptOut = join(out, 'script_v5.tsv');
  writeFileSync(scriptOut, `${scriptLines.join('\n')}\n`);

  const motionLines = ['image\tmotion\tmotion_group_duration'];
  Array.from(groupDurations.keys()).forEach((image, i) => {
    motionLines.push([image, motionCycle[i % motionCycle.length], groupDurations.get(image).toFixed(3)].join('\t'));
  });
  const motionPlan = join(out, 'motion_plan_v5.tsv');
  writeFileSync(motionPlan, `${motionLines.join('\n')}\n`);

  run('node', [
    '.agents/skills/shand-static-video/scripts/build_ass_from_script_tsv.js',
    '--script', scriptOut,
    '--output', join(out, 'subtitles.ass'),
    '--audit', join(out, 'subtitle_ass_audit_v5.json'),
    '--line-chars', '17',
    '--lead', '0.18',
    '--trail', '0.04',
    '--gap', '0.03',
    '--strict',
  ]);

  const groups = Array.from(groupDurations.entries()).map(([image, duration]) => ({ image, duration }));
  groups.push({ image: manifest.end_card_image || groups[0].image, duration: endCardSeconds });
  const music = resolve(root, manifest.music);
  run('node', [
    '.agents/skills/shand-static-video/scripts/build_still_timeline.js',
    '--audio', `${voice}:1:voice`,
    '--audio', `${music}:0.34:bgm`,
    '--fade', '0.25',
    '--final-fade', '0',
    '--motion-plan', motionPlan,
    '--motion-amplitude', '0.22',
    '--end-card-title', story.title,
    out,
    ...groups.map((group) => `${group.image}:${group.duration.toFixed(3)}`),
  ]);

  const renderInputs = {
    version: 'static-v5-duration-titlecard',
    source_v4_manifest: v4Manifest,
    source_script: scriptFile,
    slug: story.slug,
    title: story.title,
    target_seconds: targetRange,
    selected_source_indices: selected.map((row) => row.sourceIndex),
    story_seconds: Number(t.toFixed(3)),
    total_timeline_seconds: Number((t + endCardSeconds).toFixed(3)),
    end_card_seconds: endCardSeconds,
    end_card_image: manifest.end_card_image || groups[0].image,
    end_card_title: story.title,
    voice,
    voice_id: voiceId,
    music,
    bgm_volume: 0.34,
    bgm_loop: true,
    motion_amplitude: 0.22,
    final_fade_seconds: 0,
  };
  writeFileSync(join(out, 'memoryark_static_v5_render_inputs.json'), `${JSON.stringify(renderInputs, null, 2)}\n`);
  writeFileSync(join(out, 'duration_gate_v5.json'), `${JSON.stringify({
    target_seconds: targetRange,
    story_seconds: Number(t.toFixed(3)),
    total_seconds: Number((t + endCardSeconds).toFixed(3)),
    cue_count: selected.length,
    status: t + endCardSeconds >= targetRange[0] && t + endCardSeconds <= targetRange[1] ? 'pass' : 'fail',
  }, null, 2)}\n`);
  return { ...story, out, video: `${story.slug}-static-v5-duration-titlecard.mp4`, endCard: `${story.slug}-static-v5-duration-titlecard-endcard.jpg` };
}

function renderOne(result) {
  const out = result.out;
  const output = join(out, result.video);
  rmSync(output, { force: true });
  run('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${basename(output)}`, '--fps', '24'], {
    cwd: join(out, 'hyperframes'),
    stdio: 'inherit',
  });
  const endCard = join(out, result.endCard);
  const seek = Math.max(0, ffprobeDuration(output) - endCardSeconds / 2);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', seek.toFixed(3), '-i', output, '-frames:v', '1', endCard]);
  const validation = {
    version: 'static-v5-duration-titlecard',
    slug: result.slug,
    title: result.title,
    video: output,
    end_card: endCard,
    ffprobe: ffprobeJSON(output),
    duration_gate: readJSON(join(out, 'duration_gate_v5.json')),
    subtitle_audit: readJSON(join(out, 'subtitle_ass_audit_v5.json')),
    render_inputs: readJSON(join(out, 'memoryark_static_v5_render_inputs.json')),
  };
  writeFileSync(join(out, 'validation_v5_titlecard.json'), `${JSON.stringify(validation, null, 2)}\n`);
  return validation;
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function writeStoryIndex(result) {
  const validation = readJSON(join(result.out, 'validation_v5_titlecard.json'));
  const duration = Number(validation.ffprobe.format.duration).toFixed(1);
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(result.title)} v5 audit</title>
  <style>
    body { margin: 0; background: #10130f; color: #f4f0e8; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1120px; margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    p { margin: 0 0 18px; color: #c7c0b5; }
    video { width: min(100%, 540px); max-height: 80vh; display: block; background: #000; }
    img { width: min(100%, 540px); display: block; margin: 20px 0; border: 1px solid rgba(255,255,255,.16); }
    a { color: #f7d58a; }
  </style>
</head>
<body>
  <main>
    <h1>${htmlEscape(result.title)} · static v5</h1>
    <p>${duration}s · formal MP4 · clean subtitles · BGM loop · titled end-card</p>
    <video controls playsinline src="${htmlEscape(result.video)}"></video>
    <p><a href="${htmlEscape(result.video)}">open MP4</a> · <a href="validation_v5_titlecard.json">validation</a></p>
    <img src="${htmlEscape(result.endCard)}" alt="end card">
  </main>
</body>
</html>
`;
  writeFileSync(join(result.out, 'index.html'), html);
}

function writeGallery(results) {
  const galleryDir = join(root, 'outputs/memory-ark-v5-titlecard-audit');
  rmSync(galleryDir, { recursive: true, force: true });
  mkdirSync(galleryDir, { recursive: true });
  const cards = [];
  for (const result of results) {
    const linkName = result.slug;
    symlinkSync(result.out, join(galleryDir, linkName), 'dir');
    const validationFile = join(result.out, result.validation || 'validation_v5_titlecard.json');
    const validation = existsSync(validationFile) ? readJSON(validationFile) : null;
    const duration = validation?.ffprobe?.format?.duration ? Number(validation.ffprobe.format.duration).toFixed(1) : 'ready';
    const video = result.video;
    const endCard = result.endCard;
    cards.push(`      <article>
        <h2>${htmlEscape(result.title)}</h2>
        <p>${duration}s · <a href="${linkName}/index.html">detail</a> · <a href="${linkName}/${htmlEscape(video)}">mp4</a></p>
        <video controls playsinline preload="metadata" src="${linkName}/${htmlEscape(video)}"></video>
        ${endCard ? `<img src="${linkName}/${htmlEscape(endCard)}" alt="${htmlEscape(result.title)} end card">` : ''}
      </article>`);
  }
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MemoryArk static v5 titlecard audit</title>
  <style>
    body { margin: 0; background: #10130f; color: #f4f0e8; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1280px; margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 20px; font-size: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 22px; }
    article { border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 14px; background: rgba(255,255,255,.04); }
    h2 { margin: 0 0 6px; font-size: 18px; }
    p { margin: 0 0 12px; color: #c7c0b5; }
    video, img { width: 100%; display: block; background: #000; }
    img { margin-top: 12px; border: 1px solid rgba(255,255,255,.14); }
    a { color: #f7d58a; }
  </style>
</head>
<body>
  <main>
    <h1>MemoryArk static v5 titlecard audit</h1>
    <section class="grid">
${cards.join('\n')}
    </section>
  </main>
</body>
</html>
`;
  writeFileSync(join(galleryDir, 'index.html'), html);
  mkdirSync(join(process.env.HOME || '/Users/baochen10luo', 'miniserve-share'), { recursive: true });
  const shareLink = join(process.env.HOME || '/Users/baochen10luo', 'miniserve-share', 'memoryark-v5-titlecard-audit');
  rmSync(shareLink, { recursive: true, force: true });
  symlinkSync(galleryDir, shareLink, 'dir');
  return galleryDir;
}

const mode = process.argv[2] || 'all';
const built = [];
for (const story of stories) {
  console.log(`prepare ${story.slug}`);
  const result = buildOne(story);
  built.push(result);
}
if (mode !== 'prepare') {
  for (const result of built) {
    console.log(`render ${result.slug}`);
    renderOne(result);
    writeStoryIndex(result);
  }
}

const galleryItems = [...built, {
  ...includeAmyInGallery,
  out: join(root, includeAmyInGallery.out),
}];
const galleryDir = writeGallery(galleryItems);
console.log(JSON.stringify({
  mode,
  gallery: galleryDir,
  url: 'http://127.0.0.1:38080/memoryark-v5-titlecard-audit/index.html',
  stories: galleryItems.map((item) => ({ slug: item.slug, title: item.title, out: item.out })),
}, null, 2));
