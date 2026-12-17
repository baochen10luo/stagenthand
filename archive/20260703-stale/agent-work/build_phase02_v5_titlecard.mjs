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
import { basename, join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const manifestPath = join(root, 'outputs/memory-ark-phase02-static-v1/manifest.json');
const outputRoot = join(root, 'outputs/memory-ark-phase02-static-v1');
const targetRange = [150, 180];
const endCardSeconds = 3;
const bgmVolume = 0.34;
const motionAmplitude = 0.22;
const motionCycle = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];
const allowedVoices = ['ara', 'eve'];
const model = 'grok-4.3';
const provider = 'xai-oauth';

const mode = process.argv[2] || 'all';
const onlySlug = process.argv.find((arg) => arg.startsWith('--slug='))?.slice('--slug='.length) || '';
const forcePlan = process.argv.includes('--force-plan');
const forceTTS = process.argv.includes('--force-tts');
const forceRender = process.argv.includes('--force-render') || mode === 'render';

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: options.cwd || root,
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
    env: { ...process.env, ...(options.env || {}) },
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

function readJSON(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function countChars(value) {
  return Array.from(String(value).replace(/\s+/g, '')).length;
}

function hasAwkwardDuplication(value) {
  const clean = String(value).replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:\s]/g, '');
  const chars = Array.from(clean);
  for (let size = 4; size >= 2; size -= 1) {
    const seen = new Set();
    for (let i = 0; i <= chars.length - size; i += 1) {
      const token = chars.slice(i, i + size).join('');
      if (/^[一二三四五六七八九十年月日時分秒]+$/u.test(token)) continue;
      if (seen.has(token)) return token;
      seen.add(token);
    }
  }
  return '';
}

function normalizeCueText(value) {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  text = text.replace(/退讓/g, '退後');
  text = text.replace(/不讓/g, '不退後');
  text = text.replace(/輕盈自在/g, '輕盈從容');
  text = text.replace(/唱到我知道我一直有雙隱形的翅膀時/g, '唱到關於勇敢飛翔的那一句時');
  if (text && !/[。！？!?」』）)]$/u.test(text)) text += '。';
  return text;
}

function splitCueCandidates(paragraph) {
  const text = String(paragraph || '').replace(/\s+/g, '');
  const parts = text
    .split(/(?<=[。！？!?；;])/u)
    .flatMap((sentence) => sentence.split(/(?<=[，、])/u))
    .map((item) => normalizeCueText(item.replace(/[，、；;]$/u, '')))
    .filter((item) => countChars(item) >= 10);
  const chunks = [];
  for (const part of parts) {
    const chars = Array.from(part);
    if (chars.length <= 28) {
      chunks.push(part);
      continue;
    }
    for (let start = 0; start < chars.length; start += 24) {
      const chunk = normalizeCueText(chars.slice(start, start + 24).join(''));
      if (countChars(chunk) >= 10) chunks.push(chunk);
    }
  }
  return chunks;
}

function enrichShortPlan(story, source, plan) {
  let chars = plan.cues.reduce((sum, cue) => sum + countChars(cue.text), 0);
  if (chars >= 560 && plan.cues.length >= 34) return plan;

  const used = new Set(plan.cues.map((cue) => cue.text.replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:\s]/g, '')));
  const candidates = source.body.flatMap((paragraph, paragraphIndex) => (
    splitCueCandidates(paragraph).map((text) => ({
      image: paragraphIndex + 1,
      text,
      sortKey: paragraphIndex + 1,
    }))
  ));
  const additions = [];
  for (const candidate of candidates) {
    if (chars >= 730 && plan.cues.length >= 36) break;
    if (plan.cues.length + additions.length >= 48) break;
    const clean = candidate.text.replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:\s]/g, '');
    if (!clean || used.has(clean)) continue;
    if (plan.cues.some((cue) => cue.text.includes(candidate.text) || candidate.text.includes(cue.text))) continue;
    used.add(clean);
    additions.push(candidate);
    chars += countChars(candidate.text);
  }
  if (additions.length === 0) return plan;
  const cues = [...plan.cues, ...additions]
    .sort((a, b) => a.image - b.image || (a.index || 999) - (b.index || 999))
    .map((cue, index) => ({ image: cue.image, text: cue.text, index: index + 1 }));
  return { ...plan, title: story.title, cues };
}

function splitParagraphs(file) {
  const paragraphs = readFileSync(file, 'utf8')
    .split(/\n\s*\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  return { title: paragraphs[0] || '', body: paragraphs.slice(1) };
}

function imageForParagraph(story, index) {
  const files = readdirSync(story.image_dir)
    .filter((file) => /\.png$/i.test(file))
    .sort((a, b) => {
      const ai = Number(a.match(/_(\d+)\.png$/i)?.[1] || 0);
      const bi = Number(b.match(/_(\d+)\.png$/i)?.[1] || 0);
      return ai - bi || a.localeCompare(b);
    });
  const selected = files[Math.max(0, Math.min(files.length - 1, index - 1))];
  if (!selected) throw new Error(`${story.slug} has no PNG images in ${story.image_dir}`);
  return join(story.image_dir, selected);
}

function deterministicVoice(slug) {
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return allowedVoices[hash % allowedVoices.length];
}

function existingVoiceForStory(storyDir, slug) {
  const outDir = join(storyDir, 'hyperframes-final-v5-titlecard');
  const selectionPath = join(storyDir, 'voice_selection.json');
  if (existsSync(selectionPath)) {
    const selection = readJSON(selectionPath);
    if (allowedVoices.includes(selection.voice_id)) return selection.voice_id;
  }
  for (const dir of [join(storyDir, 'voice_segments'), join(outDir, 'voice_segments')]) {
    if (!existsSync(dir)) continue;
    const file = readdirSync(dir).find((item) => /^voice_\d+_(ara|eve)\.mp3$/u.test(item));
    if (file) return file.match(/_(ara|eve)\.mp3$/u)[1];
  }
  return deterministicVoice(slug);
}

function extractJSON(stdout) {
  const trimmed = stdout.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/u);
    if (!match) throw new Error(`Hermes output did not contain JSON:\n${stdout}`);
    return JSON.parse(match[0]);
  }
}

function validatePlan(story, source, rawPlan, stdout) {
  const plan = rawPlan;
  if (!Array.isArray(plan.cues) || plan.cues.length < 20) {
    throw new Error(`${story.slug} invalid cue plan: ${stdout}`);
  }
  const maxImage = source.body.length;
  plan.title = story.title;
  plan.cues = plan.cues.map((cue, index) => ({
    image: Math.max(1, Math.min(maxImage, Number(cue.image) || 1)),
    text: normalizeCueText(cue.text),
    index: index + 1,
  })).filter((cue) => cue.text);
  const chars = plan.cues.reduce((sum, cue) => sum + countChars(cue.text), 0);
  const duplicateIssues = plan.cues
    .map((cue) => ({ cue, token: hasAwkwardDuplication(cue.text) }))
    .filter((item) => item.token);
  const cueCountOk = plan.cues.length >= 34 && plan.cues.length <= 48;
  const charCountOk = chars >= 560 && chars <= 820;
  plan.audit = {
    generated_at: new Date().toISOString(),
    provider,
    model,
    cue_count: plan.cues.length,
    total_chars: chars,
    duplicate_issues: duplicateIssues.map((item) => ({ index: item.cue.index, token: item.token, text: item.cue.text })),
    status: charCountOk && cueCountOk ? 'pass' : 'review',
  };
  return { plan, chars, duplicateIssues };
}

function generateCuePlan(story, outDir) {
  const planPath = join(outDir, 'cue_plan_v5.json');
  const source = splitParagraphs(story.text);
  const durationGatePath = join(outDir, 'duration_gate_v5.json');
  const priorGate = existsSync(durationGatePath) ? readJSON(durationGatePath) : null;
  const priorDurationFailed = priorGate?.status === 'fail'
    && (Number(priorGate.total_seconds) < targetRange[0] - 0.5 || Number(priorGate.total_seconds) > targetRange[1]);
  if (existsSync(planPath) && !forcePlan && !priorDurationFailed) {
    const existing = readJSON(planPath);
    existing.cues = existing.cues.map((cue, index) => ({
      ...cue,
      index: index + 1,
      text: normalizeCueText(cue.text),
    }));
    const checked = validatePlan(story, source, existing, 'existing plan');
    if (checked.plan.audit.status === 'pass') {
      writeFileSync(planPath, `${JSON.stringify(checked.plan, null, 2)}\n`);
      return checked.plan;
    }
  }

  const numbered = source.body
    .map((paragraph, index) => `IMAGE ${index + 1}: ${paragraph}`)
    .join('\n\n');

  let feedback = '';
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const prompt = `你是短影音旁白編輯。請把以下繁體中文故事改寫成 MemoryArk 直式影片旁白 cue plan。\n\n規格：\n- 只輸出 JSON，不要 Markdown，不要解釋。\n- JSON schema: {\"title\": string, \"cues\": [{\"image\": number, \"text\": string}]}\n- title 必須是：${story.title}\n- 不要把標題當作旁白 cue。\n- 保留每個 IMAGE 的主情節與情緒，image 欄位必須對應來源 IMAGE number。\n- 全部 cue text 合計 700 到 820 個中文字，這是硬性要求。\n- 產生 36 到 44 個 cues，絕對不要超過 48 個 cues。\n- 每個 cue 自然口語、12 到 28 個中文字，最多 32 字。\n- 每個 cue 必須是修過的完整句或完整短句，保留自然標點。\n- 不要在同一句重複同一詞組，例如「清晨...清晨」。\n- 不要用條列、章節名、來源說明、括號註解。\n- 使用溫暖、清楚、可朗讀的旁白語氣。\n- 保留人名、關係、轉折與結尾祝福或領悟。\n${feedback}\n故事來源：\n${numbered}`;

    const stdout = run('hermes', [
      '-z',
      prompt,
      '--provider',
      provider,
      '-m',
      model,
      '--ignore-rules',
    ]);
    last = validatePlan(story, source, enrichShortPlan(story, source, extractJSON(stdout)), stdout);
    if (last.plan.audit.status === 'pass') break;
    const duplicateText = last.duplicateIssues.length > 0
      ? ` 另外這些 cue 有重複詞問題：${last.duplicateIssues.slice(0, 5).map((item) => `${item.cue.index}:${item.token}`).join('、')}。`
      : '';
    feedback = `\n上一版總字數是 ${last.chars}、cue 數是 ${last.plan.cues.length}，或內容不合格。請重做，務必讓全部 cue text 合計 700 到 820 個中文字，且 cue 數 36 到 44。${duplicateText}\n`;
  }

  if (!last || last.plan.audit.status !== 'pass') {
    throw new Error(`${story.slug} cue plan failed hard bounds: chars=${last?.chars} cues=${last?.plan?.cues?.length} duplicates=${last?.duplicateIssues.length}`);
  }
  const plan = last.plan;
  writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}

function buildVoiceCache(storyDir, voiceId) {
  const cache = new Map();
  const dirs = [
    join(storyDir, 'voice_segments'),
    join(storyDir, 'hyperframes-final-v5-titlecard', 'voice_segments'),
    join(storyDir, 'hyperframes-final-jiangzicui-style-v5-duration', 'voice_segments_clean'),
    join(storyDir, 'hyperframes-final-jiangzicui-style-v5-duration', 'voice_segments'),
  ];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.mp3.txt') || !file.includes(`_${voiceId}.mp3.txt`)) continue;
      const text = readFileSync(join(dir, file), 'utf8').trim();
      const mp3 = join(dir, file.replace(/\.txt$/u, ''));
      if (text && existsSync(mp3)) cache.set(text, mp3);
    }
  }
  return cache;
}

function safeSegmentName(index, voiceId) {
  return `voice_${String(index + 1).padStart(3, '0')}_${voiceId}.mp3`;
}

function synthesizeVoice(story, storyDir, outDir, plan, voiceId) {
  const voiceDir = join(outDir, 'voice_segments');
  mkdirSync(voiceDir, { recursive: true });
  const cache = buildVoiceCache(storyDir, voiceId);
  const segmentFiles = [];
  for (let i = 0; i < plan.cues.length; i += 1) {
    const cue = plan.cues[i];
    const segment = join(voiceDir, safeSegmentName(i, voiceId));
    const txt = `${segment}.txt`;
    if (!forceTTS && existsSync(segment) && existsSync(txt) && readFileSync(txt, 'utf8').trim() === cue.text) {
      segmentFiles.push(segment);
      continue;
    }
    const cached = cache.get(cue.text);
    if (!forceTTS && cached) {
      copyFileSync(cached, segment);
      writeFileSync(txt, cue.text);
      segmentFiles.push(segment);
      continue;
    }
    console.log(`tts ${story.slug} ${i + 1}/${plan.cues.length}: ${cue.text}`);
    run('./shand', [
      'xai',
      'voice',
      'probe',
      '--voice',
      voiceId,
      '--language',
      'zh',
      '--codec',
      'mp3',
      '--text',
      cue.text,
      '--output',
      segment,
    ], { stdio: 'inherit' });
    writeFileSync(txt, cue.text);
    segmentFiles.push(segment);
  }
  const segmentDurations = segmentFiles.map((file) => ffprobeDuration(file));
  const rawStorySeconds = segmentDurations.reduce((sum, duration) => sum + duration, 0);
  const targetStoryMin = targetRange[0] - endCardSeconds + 0.75;
  const pauseAfterSeconds = rawStorySeconds < targetStoryMin && segmentFiles.length > 1
    ? Number(((targetStoryMin - rawStorySeconds) / (segmentFiles.length - 1)).toFixed(3))
    : 0;
  let silenceFile = '';
  const concatLines = [];
  if (pauseAfterSeconds > 0) {
    silenceFile = join(outDir, `silence_${Math.round(pauseAfterSeconds * 1000)}ms.mp3`);
    run('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=24000:cl=mono',
      '-t',
      pauseAfterSeconds.toFixed(3),
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      silenceFile,
    ]);
  }
  for (let i = 0; i < segmentFiles.length; i += 1) {
    concatLines.push(`file '${segmentFiles[i].replaceAll("'", "'\\''")}'`);
    if (silenceFile && i < segmentFiles.length - 1) concatLines.push(`file '${silenceFile.replaceAll("'", "'\\''")}'`);
  }
  const concatFile = join(outDir, 'voice_segments_v5.ffconcat');
  writeFileSync(concatFile, `${concatLines.join('\n')}\n`);
  const narration = join(outDir, `narration_xai_${voiceId}_v5.mp3`);
  const ffmpegArgs = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatFile];
  if (pauseAfterSeconds > 0) {
    ffmpegArgs.push('-c:a', 'libmp3lame', '-q:a', '4');
  } else {
    ffmpegArgs.push('-c', 'copy');
  }
  ffmpegArgs.push(narration);
  run('ffmpeg', ffmpegArgs);
  return { narration, segmentFiles, pauseAfterSeconds };
}

function writeScriptAndMotion(story, outDir, plan, segmentFiles, pauseAfterSeconds = 0) {
  const rows = [];
  let t = 0;
  for (let i = 0; i < plan.cues.length; i += 1) {
    const cue = plan.cues[i];
    const duration = ffprobeDuration(segmentFiles[i]) + (i < plan.cues.length - 1 ? pauseAfterSeconds : 0);
    rows.push({
      scene: i + 1,
      start: t,
      end: t + duration,
      image: imageForParagraph(story, cue.image),
      imageNo: cue.image,
      narration: cue.text,
    });
    t += duration;
  }

  const groupDurations = new Map();
  for (const row of rows) {
    groupDurations.set(row.image, (groupDurations.get(row.image) || 0) + (row.end - row.start));
  }
  let currentImage = '';
  let offset = 0;
  const script = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration'];
  for (const row of rows) {
    if (row.image !== currentImage) {
      currentImage = row.image;
      offset = 0;
    }
    const motion = motionCycle[(row.imageNo - 1) % motionCycle.length];
    const groupDuration = groupDurations.get(row.image);
    script.push([
      row.scene,
      row.start.toFixed(3),
      row.end.toFixed(3),
      row.image,
      motion,
      offset.toFixed(3),
      groupDuration.toFixed(3),
      row.narration,
    ].join('\t'));
    offset += row.end - row.start;
  }
  const scriptFile = join(outDir, 'script_v5.tsv');
  writeFileSync(scriptFile, `${script.join('\n')}\n`);

  const motion = ['image\tmotion\tmotion_group_duration'];
  for (const [image, duration] of groupDurations.entries()) {
    const imageNo = Number(basename(image).match(/_(\d+)\.png$/u)?.[1] || 1);
    motion.push([image, motionCycle[(imageNo - 1) % motionCycle.length], duration.toFixed(3)].join('\t'));
  }
  const motionPlan = join(outDir, 'motion_plan_v5.tsv');
  writeFileSync(motionPlan, `${motion.join('\n')}\n`);
  return { scriptFile, motionPlan, rows, groupDurations, storySeconds: t };
}

function musicFileFor(storyDir) {
  const selectionPath = join(storyDir, 'music', 'music_selection.json');
  if (existsSync(selectionPath)) {
    const selected = readJSON(selectionPath);
    if (selected.file && existsSync(selected.file)) return selected.file;
  }
  const musicDir = join(storyDir, 'music');
  if (existsSync(musicDir)) {
    const found = readdirSync(musicDir).find((file) => /^jamendo_.*\.mp3$/u.test(file));
    if (found) return join(musicDir, found);
  }
  throw new Error(`missing music file under ${storyDir}/music`);
}

function writeHyperFrames(story, outDir, narration, music, motionPlan, groupDurations) {
  const groups = Array.from(groupDurations.entries()).map(([image, duration]) => ({ image, duration }));
  const endCardImage = imageForParagraph(story, 1);
  groups.push({ image: endCardImage, duration: endCardSeconds });
  run('node', [
    '.agents/skills/shand-static-video/scripts/build_still_timeline.js',
    '--audio',
    `${narration}:1:voice`,
    '--audio',
    `${music}:${bgmVolume}:bgm`,
    '--fade',
    '0.25',
    '--final-fade',
    '0',
    '--motion-plan',
    motionPlan,
    '--motion-amplitude',
    String(motionAmplitude),
    '--end-card-title',
    story.title,
    outDir,
    ...groups.map((group) => `${group.image}:${group.duration.toFixed(3)}`),
  ]);
  return { endCardImage, totalTimelineSeconds: groups.reduce((sum, group) => sum + group.duration, 0) };
}

function writeStoryIndex(result) {
  const validation = readJSON(join(result.outDir, 'validation_v5_titlecard.json'));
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
    <p>${duration}s · final MP4 · subtitle audit ${htmlEscape(validation.subtitle_audit.status)} · BGM loop · titled end-card</p>
    <video controls playsinline src="${htmlEscape(result.video)}"></video>
    <p><a href="${htmlEscape(result.video)}">open MP4</a> · <a href="validation_v5_titlecard.json">validation</a></p>
    <img src="${htmlEscape(result.endCard)}" alt="end card">
  </main>
</body>
</html>
`;
  writeFileSync(join(result.outDir, 'index.html'), html);
}

function renderAndValidate(story, outDir, renderInputs) {
  const video = `${story.slug}-static-v5-titlecard.mp4`;
  const output = join(outDir, video);
  if (forceRender || !existsSync(output)) {
    rmSync(output, { force: true });
    run('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${video}`, '--fps', '24'], {
      cwd: join(outDir, 'hyperframes'),
      stdio: 'inherit',
    });
  }
  const endCard = `${story.slug}-static-v5-titlecard-endcard.jpg`;
  const endCardPath = join(outDir, endCard);
  const seek = Math.max(0, ffprobeDuration(output) - endCardSeconds / 2);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', seek.toFixed(3), '-i', output, '-frames:v', '1', endCardPath]);
  const validation = {
    version: 'static-v5-titlecard',
    slug: story.slug,
    title: story.title,
    video: output,
    end_card: endCardPath,
    ffprobe: ffprobeJSON(output),
    duration_gate: readJSON(join(outDir, 'duration_gate_v5.json')),
    subtitle_audit: readJSON(join(outDir, 'subtitle_ass_audit_v5.json')),
    render_inputs: renderInputs,
  };
  writeFileSync(join(outDir, 'validation_v5_titlecard.json'), `${JSON.stringify(validation, null, 2)}\n`);
  return { slug: story.slug, title: story.title, outDir, video, endCard, validation };
}

function existingResultForStory(story) {
  const outDir = join(outputRoot, story.slug, 'hyperframes-final-v5-titlecard');
  const validationPath = join(outDir, 'validation_v5_titlecard.json');
  if (!existsSync(validationPath) || forceRender || forcePlan || forceTTS) return null;
  const validation = readJSON(validationPath);
  const video = basename(validation.video || `${story.slug}-static-v5-titlecard.mp4`);
  const endCard = basename(validation.end_card || `${story.slug}-static-v5-titlecard-endcard.jpg`);
  const duration = Number(validation.ffprobe?.format?.duration || 0);
  const expected = Number(validation.render_inputs?.total_timeline_seconds || 0);
  const synced = expected > 0 && Math.abs(duration - expected) < 0.25;
  const valid = duration >= targetRange[0]
    && duration <= targetRange[1]
    && synced
    && validation.duration_gate?.status === 'pass'
    && validation.subtitle_audit?.status === 'pass'
    && existsSync(join(outDir, video))
    && existsSync(join(outDir, endCard));
  if (!valid) return null;
  return {
    slug: story.slug,
    title: story.title,
    outDir,
    video,
    endCard,
    validation,
  };
}

function writeGallery(results) {
  const galleryDir = join(root, 'outputs/memory-ark-phase02-v5-titlecard-audit');
  rmSync(galleryDir, { recursive: true, force: true });
  mkdirSync(galleryDir, { recursive: true });
  const cards = [];
  for (const result of results) {
    symlinkSync(result.outDir, join(galleryDir, result.slug), 'dir');
    const validation = result.validation || readJSON(join(result.outDir, 'validation_v5_titlecard.json'));
    const duration = Number(validation.ffprobe.format.duration).toFixed(1);
    const gate = validation.duration_gate.status;
    const subtitle = validation.subtitle_audit.status;
    cards.push(`      <article>
        <h2>${htmlEscape(result.title)}</h2>
        <p>${duration}s · gate ${htmlEscape(gate)} · subtitles ${htmlEscape(subtitle)} · <a href="${result.slug}/index.html">detail</a> · <a href="${result.slug}/${htmlEscape(result.video)}">mp4</a></p>
        <video controls playsinline preload="metadata" src="${result.slug}/${htmlEscape(result.video)}"></video>
        <img src="${result.slug}/${htmlEscape(result.endCard)}" alt="${htmlEscape(result.title)} end card">
      </article>`);
  }
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MemoryArk phase2 static v5 titlecard audit</title>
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
    <h1>MemoryArk phase2 static v5 titlecard audit</h1>
    <section class="grid">
${cards.join('\n')}
    </section>
  </main>
</body>
</html>
`;
  writeFileSync(join(galleryDir, 'index.html'), html);
  const shareRoot = join(process.env.HOME || '/Users/baochen10luo', 'miniserve-share');
  mkdirSync(shareRoot, { recursive: true });
  const shareLink = join(shareRoot, 'memoryark-phase02-v5-titlecard-audit');
  rmSync(shareLink, { recursive: true, force: true });
  symlinkSync(galleryDir, shareLink, 'dir');
  return galleryDir;
}

function buildOne(story) {
  const storyDir = join(outputRoot, story.slug);
  mkdirSync(storyDir, { recursive: true });
  const outDir = join(storyDir, 'hyperframes-final-v5-titlecard');
  mkdirSync(outDir, { recursive: true });
  const plan = generateCuePlan(story, outDir);
  const voiceId = existingVoiceForStory(storyDir, story.slug);
  writeFileSync(join(storyDir, 'voice_selection.json'), `${JSON.stringify({
    provider: 'xai-oauth',
    voice_id: voiceId,
    selected_at: new Date().toISOString(),
    sticky: true,
  }, null, 2)}\n`);
  const { narration, segmentFiles, pauseAfterSeconds } = synthesizeVoice(story, storyDir, outDir, plan, voiceId);
  const { scriptFile, motionPlan, groupDurations, storySeconds } = writeScriptAndMotion(story, outDir, plan, segmentFiles, pauseAfterSeconds);
  run('node', [
    '.agents/skills/shand-static-video/scripts/build_ass_from_script_tsv.js',
    '--script',
    scriptFile,
    '--output',
    join(outDir, 'subtitles.ass'),
    '--audit',
    join(outDir, 'subtitle_ass_audit_v5.json'),
    '--protect',
    [story.title, ...story.title.split(/[：:｜|，,]/u)].filter(Boolean).join(','),
    '--line-chars',
    '17',
    '--lead',
    '0.18',
    '--trail',
    '0.04',
    '--gap',
    '0.03',
    '--strict',
  ]);
  const music = musicFileFor(storyDir);
  const { endCardImage, totalTimelineSeconds } = writeHyperFrames(story, outDir, narration, music, motionPlan, groupDurations);
  const durationGate = {
    target_seconds: targetRange,
    story_seconds: Number(storySeconds.toFixed(3)),
    total_seconds: Number(totalTimelineSeconds.toFixed(3)),
    cue_count: plan.cues.length,
    narration_chars: plan.cues.reduce((sum, cue) => sum + countChars(cue.text), 0),
    status: totalTimelineSeconds >= targetRange[0] && totalTimelineSeconds <= targetRange[1] ? 'pass' : 'fail',
  };
  writeFileSync(join(outDir, 'duration_gate_v5.json'), `${JSON.stringify(durationGate, null, 2)}\n`);
  if (durationGate.status !== 'pass') {
    throw new Error(`${story.slug} duration gate failed before render: ${durationGate.total_seconds}s`);
  }
  const renderInputs = {
    version: 'static-v5-titlecard',
    slug: story.slug,
    title: story.title,
    source_text: story.text,
    image_dir: story.image_dir,
    cue_plan: join(outDir, 'cue_plan_v5.json'),
    script: scriptFile,
    subtitles: join(outDir, 'subtitles.ass'),
    motion_plan: motionPlan,
    target_seconds: targetRange,
    story_seconds: Number(storySeconds.toFixed(3)),
    total_timeline_seconds: Number(totalTimelineSeconds.toFixed(3)),
    end_card_seconds: endCardSeconds,
    end_card_image: endCardImage,
    end_card_title: story.title,
    voice: narration,
    voice_id: voiceId,
    inter_cue_pause_seconds: pauseAfterSeconds,
    music,
    bgm_volume: bgmVolume,
    bgm_loop: true,
    motion_amplitude: motionAmplitude,
    final_fade_seconds: 0,
    title_card_position: 'end',
  };
  writeFileSync(join(outDir, 'memoryark_static_v5_render_inputs.json'), `${JSON.stringify(renderInputs, null, 2)}\n`);
  if (mode === 'prepare') return { slug: story.slug, title: story.title, outDir, renderInputs };
  const result = renderAndValidate(story, outDir, renderInputs);
  writeStoryIndex(result);
  return result;
}

const manifest = readJSON(manifestPath);
const existingCompleted = [];
const amyExistingDir = join(outputRoot, 'memoryark-amy-rose-dance', 'hyperframes-final-jiangzicui-style-v5-duration');
const amyExistingValidation = join(amyExistingDir, 'validation_v5_titlecard.json');
if (!onlySlug && existsSync(amyExistingValidation)) {
  existingCompleted.push({
    slug: 'memoryark-amy-rose-dance',
    title: '艾米的玫瑰舞步',
    outDir: amyExistingDir,
    video: 'memoryark-amy-rose-dance-static-v5-duration-titlecard.mp4',
    endCard: 'memoryark-amy-rose-dance-static-v5-duration-titlecard-endcard.jpg',
    validation: readJSON(amyExistingValidation),
  });
}
for (const story of manifest.stories) {
  if (onlySlug && story.slug !== onlySlug) continue;
  if (existingCompleted.some((item) => item.slug === story.slug)) continue;
  const existing = existingResultForStory(story);
  if (existing) existingCompleted.push(existing);
}
const stories = manifest.stories
  .filter((story) => !onlySlug || story.slug === onlySlug)
  .filter((story) => !(existingCompleted.some((item) => item.slug === story.slug)));
if (stories.length === 0) throw new Error(`No stories matched ${onlySlug}`);

const results = [];
for (const story of stories) {
  console.log(`prepare ${story.slug}`);
  const result = buildOne(story);
  results.push(result);
}

if (mode !== 'prepare') {
  const complete = results.filter((result) => existsSync(join(result.outDir, 'validation_v5_titlecard.json')));
  const gallery = writeGallery([...existingCompleted, ...complete]);
  console.log(JSON.stringify({
    mode,
    gallery,
    url: 'http://127.0.0.1:38080/memoryark-phase02-v5-titlecard-audit/index.html',
    stories: [...existingCompleted, ...complete].map((item) => ({
      slug: item.slug,
      title: item.title,
      out: item.outDir,
      video: join(item.outDir, item.video),
    })),
  }, null, 2));
}
