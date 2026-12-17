#!/usr/bin/env node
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
import { basename, dirname, join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = process.env.SHAND_REPO_ROOT || '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const home = process.env.HOME || '/Users/baochen10luo';
const inventoryPath = join(root, 'outputs/memory-ark-phase01-production-inventory/phase01_inventory.json');
const outputRoot = join(root, 'outputs/memory-ark-phase01-static-v1');
const galleryDir = join(root, 'outputs/memory-ark-phase01-v5-titlecard-audit');
const galleryURL = 'http://127.0.0.1:38080/memoryark-phase01-v5-titlecard-audit/index.html';
const targetRange = [150, 180];
const endCardSeconds = 3;
const bgmVolume = 0.32;
const motionAmplitude = 0.22;
const motionCycle = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];
const voiceCandidates = ['ara', 'eve'];
const voiceLanguage = 'cmn-CN';
const scriptLanguage = 'zh-Hant';
const provider = 'xai-oauth';
const model = 'grok-4.3';

const args = process.argv.slice(2);
const onlySlug = args.find((arg) => arg.startsWith('--slug='))?.slice('--slug='.length) || '';
const limit = Number(args.find((arg) => arg.startsWith('--limit='))?.slice('--limit='.length) || 0);
const forcePlan = args.includes('--force-plan');
const forceTTS = args.includes('--force-tts');
const forceRender = args.includes('--force-render');
const renderOnly = args.includes('--render-only');
const prepareOnly = args.includes('--prepare-only');

function run(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: options.cwd || root,
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
    env: { ...process.env, ...(options.env || {}) },
  });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${cmdArgs.join(' ')} failed\n${result.stdout || ''}\n${result.stderr || ''}`);
  }
  return result.stdout || '';
}

function readJSON(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJSON(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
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
    '-v',
    'error',
    '-show_entries',
    'format=duration:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,duration',
    '-of',
    'json',
    file,
  ], { encoding: 'utf8' }));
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

function cleanTitle(raw) {
  return String(raw || '')
    .replace(/^#+\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitArticle(file) {
  const paragraphs = readFileSync(file, 'utf8')
    .split(/\n\s*\n/)
    .map((item) => item.trim())
    .filter(Boolean);
  const title = cleanTitle(paragraphs[0] || '');
  return { title, body: paragraphs.slice(1) };
}

function normalizeCueText(value) {
  let text = String(value || '').replace(/\s+/g, ' ').trim();
  text = text.replace(/^[-*•\d.、\s]+/u, '').trim();
  text = text.replace(/^#+\s*/u, '').trim();
  if (text && !/[。！？!?」』）)]$/u.test(text)) text += '。';
  return text;
}

function extractJSON(stdout) {
  const trimmed = stdout.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/u);
    if (!match) throw new Error(`model output did not contain JSON:\n${stdout}`);
    return JSON.parse(match[0]);
  }
}

function storyImages(story) {
  return readdirSync(story.storybook_dir)
    .filter((file) => /^storyPic_\d+(?:_[^.]+)?\.(png|jpe?g|webp)$/iu.test(file))
    .sort((a, b) => {
      const ai = Number(a.match(/storyPic_(\d+)/iu)?.[1] || 0);
      const bi = Number(b.match(/storyPic_(\d+)/iu)?.[1] || 0);
      return ai - bi || a.localeCompare(b, 'en', { numeric: true });
    })
    .map((file) => join(story.storybook_dir, file));
}

function imageForPage(story, page) {
  const images = storyImages(story);
  const index = Math.max(1, Math.min(images.length - 1, Number(page) || 1));
  return images[index];
}

function coverImage(story) {
  const images = storyImages(story);
  if (images.length === 0) throw new Error(`${story.slug} has no storybook images`);
  return images[0];
}

function validatePlan(story, source, rawPlan) {
  const maxPage = Math.max(1, source.body.length);
  const titleNorm = cleanTitle(story.title || source.title);
  const cues = (rawPlan.cues || []).map((cue, index) => ({
    index: index + 1,
    image: Math.max(1, Math.min(maxPage, Number(cue.image) || 1)),
    text: normalizeCueText(cue.text),
  })).filter((cue) => cue.text && cue.text !== titleNorm);
  const totalChars = cues.reduce((sum, cue) => sum + countChars(cue.text), 0);
  const issues = [];
  if (cues.length < 34 || cues.length > 46) issues.push(`cue_count=${cues.length}`);
  if (totalChars < 500 || totalChars > 760) issues.push(`chars=${totalChars}`);
  if (cues.some((cue) => countChars(cue.text) < 8 || countChars(cue.text) > 34)) issues.push('cue_length_out_of_range');
  return {
    title: titleNorm,
    cues,
    audit: {
      generated_at: new Date().toISOString(),
      provider,
      model,
      cue_count: cues.length,
      total_chars: totalChars,
      status: issues.length === 0 ? 'pass' : 'review',
      issues,
    },
  };
}

function generateCuePlan(story, outDir) {
  const planPath = join(outDir, 'source_cue_plan_v5.json');
  const source = splitArticle(story.article_txt);
  story.title = story.title || source.title;
  if (existsSync(planPath) && !forcePlan) {
    const existing = validatePlan(story, source, readJSON(planPath));
    if (existing.audit.status === 'pass') {
      writeJSON(planPath, existing);
      return existing;
    }
  }
  if (renderOnly) {
    throw new Error(`${story.slug} missing valid cue plan and --render-only was set`);
  }

  const numbered = source.body.map((paragraph, index) => `IMAGE ${index + 1}: ${paragraph}`).join('\n\n');
  let feedback = '';
  let last = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const prompt = `你是 MemoryArk 直式短影音旁白編輯。請把以下繁體中文故事改寫成圖片動畫影片 cue plan。\n\n規格：\n- 只輸出 JSON，不要 Markdown，不要解釋。\n- JSON schema: {"title": string, "cues": [{"image": number, "text": string}]}\n- title 必須是：${story.title || source.title}\n- 不要把標題、章節名、來源說明當作旁白 cue。\n- image 欄位必須對應來源 IMAGE number，保持故事順序。\n- 全部 cue text 合計 620 到 720 個中文字，這是硬性要求。\n- 產生 36 到 44 個 cues。\n- 每個 cue 自然口語、12 到 28 個中文字，最多 32 字。\n- 每個 cue 必須是完整可朗讀短句，保留自然標點。\n- 使用溫暖、清楚、可朗讀的繁體中文旁白語氣。\n- 保留人名、關係、信仰轉折、情緒弧線與結尾領悟。\n${feedback}\n故事來源：\n${numbered}`;
    const stdout = run('hermes', [
      '-z',
      prompt,
      '--provider',
      provider,
      '-m',
      model,
      '--ignore-rules',
    ]);
    try {
      last = validatePlan(story, source, extractJSON(stdout));
    } catch (error) {
      last = {
        title: story.title || source.title,
        cues: [],
        audit: {
          generated_at: new Date().toISOString(),
          provider,
          model,
          cue_count: 0,
          total_chars: 0,
          status: 'review',
          issues: [`invalid_json: ${error.message}`],
        },
      };
    }
    if (last.audit.status === 'pass') break;
    feedback = `\n上一版不合格：${last.audit.issues.join('、')}。請重做，務必讓總字數 620-720、cue 數 36-44，且每句自然完整。\n`;
  }
  if (!last || last.audit.status !== 'pass') {
    throw new Error(`${story.slug} cue plan failed: ${JSON.stringify(last?.audit || {})}`);
  }
  writeJSON(planPath, last);
  return last;
}

function stableSeed(slug) {
  let hash = 2166136261;
  for (const char of slug) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return 1782050000000 + hash;
}

function pickVoice(storyDir, slug) {
  const selectionPath = join(storyDir, 'voice_selection.json');
  if (existsSync(selectionPath) && !forceTTS) {
    const existing = readJSON(selectionPath);
    if (
      existing.selection_mode === 'random-sticky' &&
      existing.language === voiceLanguage &&
      voiceCandidates.includes(existing.voice_id)
    ) {
      return existing;
    }
  }
  const seed = stableSeed(slug);
  const stdout = run('./shand', [
    'xai',
    'voice',
    'pick',
    '--voices',
    voiceCandidates.join(','),
    '--seed',
    String(seed),
  ]);
  const picked = JSON.parse(stdout);
  const voiceID = typeof picked.voice === 'string' ? picked.voice : picked.voice?.id;
  if (!voiceCandidates.includes(voiceID)) throw new Error(`unexpected voice pick: ${stdout}`);
  const selection = {
    provider,
    auth: 'oauth',
    capability: 'tts',
    selection_mode: 'random-sticky',
    candidates: voiceCandidates,
    seed,
    voice_id: voiceID,
    language: voiceLanguage,
    script_language: scriptLanguage,
    codec: 'mp3',
    selected_at: new Date().toISOString(),
    status: 'done',
    note: 'Random-sticky per video; Mandarin pronunciation requested with cmn-CN while narration text remains Traditional Chinese.',
  };
  writeJSON(selectionPath, selection);
  return selection;
}

function quoteConcatPath(file) {
  return String(file).replaceAll("'", "'\\''");
}

function synthesizeVoice(story, outDir, plan, selection) {
  const voiceDir = join(outDir, 'voice_segments');
  mkdirSync(voiceDir, { recursive: true });
  const segments = [];
  for (let i = 0; i < plan.cues.length; i += 1) {
    const cue = plan.cues[i];
    const segment = join(voiceDir, `voice_${String(i + 1).padStart(3, '0')}_${selection.voice_id}_cmnCN.mp3`);
    const textFile = `${segment}.txt`;
    if (
      !forceTTS &&
      existsSync(segment) &&
      existsSync(textFile) &&
      readFileSync(textFile, 'utf8').trim() === cue.text
    ) {
      segments.push(segment);
      continue;
    }
    console.log(`tts ${story.slug} ${i + 1}/${plan.cues.length} ${selection.voice_id} ${voiceLanguage}`);
    run('./shand', [
      'xai',
      'voice',
      'probe',
      '--voice',
      selection.voice_id,
      '--language',
      voiceLanguage,
      '--codec',
      'mp3',
      '--text',
      cue.text,
      '--output',
      segment,
    ]);
    writeFileSync(textFile, `${cue.text}\n`);
    segments.push(segment);
  }

  const concatFile = join(outDir, 'voice_segments_v5.ffconcat');
  writeFileSync(concatFile, [
    'ffconcat version 1.0',
    ...segments.map((segment) => `file '${quoteConcatPath(segment)}'`),
  ].join('\n') + '\n');
  const narration = join(outDir, `narration_xai_${selection.voice_id}_cmnCN_v5.mp3`);
  if (forceTTS || !existsSync(narration)) {
    run('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatFile,
      '-c:a',
      'libmp3lame',
      '-b:a',
      '128k',
      narration,
    ]);
  }
  return { narration, segmentFiles: segments, concatFile };
}

function writeScriptAndMotion(story, outDir, plan, segmentFiles) {
  const cues = [];
  let t = 0;
  for (let i = 0; i < plan.cues.length; i += 1) {
    const cue = plan.cues[i];
    const duration = ffprobeDuration(segmentFiles[i]);
    const image = imageForPage(story, cue.image);
    cues.push({
      scene: i + 1,
      start: t,
      end: t + duration,
      image,
      source_page: cue.image,
      storybook_image_page: cue.image + 1,
      narration: cue.text,
      subtitle: cue.text,
      voice_segment: segmentFiles[i],
      voice_duration: Number(duration.toFixed(3)),
    });
    t += duration;
  }

  const groupDurations = new Map();
  const pageByImage = new Map();
  for (const cue of cues) {
    groupDurations.set(cue.image, (groupDurations.get(cue.image) || 0) + (cue.end - cue.start));
    pageByImage.set(cue.image, cue.source_page);
  }

  const scriptLines = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration'];
  let currentImage = '';
  let offset = 0;
  for (const cue of cues) {
    if (cue.image !== currentImage) {
      currentImage = cue.image;
      offset = 0;
    }
    const motion = motionCycle[((cue.source_page || 1) - 1) % motionCycle.length];
    const duration = cue.end - cue.start;
    scriptLines.push([
      cue.scene,
      cue.start.toFixed(3),
      cue.end.toFixed(3),
      cue.image,
      motion,
      offset.toFixed(3),
      (groupDurations.get(cue.image) || duration).toFixed(3),
      cue.narration,
    ].join('\t'));
    offset += duration;
  }

  const motionLines = ['image\tmotion\tmotion_group_duration'];
  for (const [image, duration] of groupDurations.entries()) {
    const page = pageByImage.get(image) || 1;
    motionLines.push([image, motionCycle[(page - 1) % motionCycle.length], duration.toFixed(3)].join('\t'));
  }

  const cuePlan = join(outDir, 'cue_plan_v5.json');
  const script = join(outDir, 'script_v5.tsv');
  const motionPlan = join(outDir, 'motion_plan_v5.tsv');
  writeJSON(cuePlan, cues);
  writeFileSync(script, `${scriptLines.join('\n')}\n`);
  writeFileSync(motionPlan, `${motionLines.join('\n')}\n`);
  return { cuePlan, script, motionPlan, cues, groupDurations, storySeconds: t };
}

function buildASS(script, outDir) {
  run('node', [
    '.agents/skills/shand-static-video/scripts/build_ass_from_script_tsv.js',
    '--script',
    script,
    '--output',
    join(outDir, 'subtitles.ass'),
    '--audit',
    join(outDir, 'subtitle_ass_audit_v5.json'),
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
}

function localMusicPool() {
  const stdout = run('find', ['outputs', '-path', '*/music/music_selection.json', '-type', 'f']);
  const seen = new Map();
  for (const file of stdout.trim().split('\n').filter(Boolean)) {
    const selection = readJSON(join(root, file));
    const musicFile = selection.file && existsSync(selection.file)
      ? selection.file
      : selection.file && existsSync(resolve(root, selection.file))
        ? resolve(root, selection.file)
        : '';
    if (!musicFile) continue;
    const id = String(selection.id || selection.track_id || basename(musicFile));
    if (!seen.has(id)) seen.set(id, { file: musicFile, selection });
  }
  return Array.from(seen.values());
}

function chooseMusic(story, storyDir) {
  const musicDir = join(storyDir, 'music');
  const selectionPath = join(musicDir, 'music_selection.json');
  if (existsSync(selectionPath)) {
    const existing = readJSON(selectionPath);
    if (existing.file && existsSync(existing.file)) return { file: existing.file, selection: existing };
  }
  const pool = localMusicPool();
  if (pool.length === 0) throw new Error('no local Jamendo music pool found');
  const picked = pool[stableSeed(story.slug) % pool.length];
  mkdirSync(musicDir, { recursive: true });
  const trackID = String(picked.selection.id || picked.selection.track_id || basename(picked.file).replace(/\D/g, '') || 'local');
  const target = join(musicDir, `jamendo_${trackID}.mp3`);
  copyFileSync(picked.file, target);
  const selection = {
    ...picked.selection,
    mode: 'reuse_local_jamendo_pool_for_phase01_batch',
    selected_at: new Date().toISOString(),
    source_selection: picked.selection.source_selection || picked.selection.file || picked.file,
    file: target,
    id: trackID,
  };
  writeJSON(selectionPath, selection);
  return { file: target, selection };
}

function buildHyperFrames(story, outDir, narration, music, motionPlan, groupDurations) {
  const groups = Array.from(groupDurations.entries()).map(([image, duration]) => ({ image, duration }));
  groups.push({ image: coverImage(story), duration: endCardSeconds });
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
  return {
    sceneGroups: groups,
    totalTimelineSeconds: groups.reduce((sum, group) => sum + group.duration, 0),
  };
}

function applyStoryTailHold(timeline) {
  const rawTotal = timeline.storySeconds + endCardSeconds;
  const tailHold = rawTotal < targetRange[0] ? Number((targetRange[0] - rawTotal + 0.75).toFixed(3)) : 0;
  if (tailHold <= 0) return { ...timeline, storyTailHoldSeconds: 0 };
  const entries = Array.from(timeline.groupDurations.entries());
  if (entries.length === 0) return { ...timeline, storyTailHoldSeconds: 0 };
  const lastImage = entries[entries.length - 1][0];
  timeline.groupDurations.set(lastImage, (timeline.groupDurations.get(lastImage) || 0) + tailHold);
  const motionLines = ['image\tmotion\tmotion_group_duration'];
  Array.from(timeline.groupDurations.entries()).forEach(([image, duration], index) => {
    motionLines.push([image, motionCycle[index % motionCycle.length], duration.toFixed(3)].join('\t'));
  });
  writeFileSync(timeline.motionPlan, `${motionLines.join('\n')}\n`);
  return {
    ...timeline,
    storySeconds: timeline.storySeconds + tailHold,
    storyTailHoldSeconds: tailHold,
  };
}

function validExisting(story, outDir) {
  const validationPath = join(outDir, 'validation_v5_titlecard.json');
  if (!existsSync(validationPath) || forcePlan || forceTTS || forceRender) return null;
  const validation = readJSON(validationPath);
  const video = validation.video || join(outDir, `${story.slug}-static-v5-titlecard.mp4`);
  const duration = Number(validation.ffprobe?.format?.duration || 0);
  const expected = Number(validation.render_inputs?.total_timeline_seconds || 0);
  const ok = validation.status === 'pass'
    && duration >= targetRange[0]
    && duration <= targetRange[1]
    && expected > 0
    && Math.abs(duration - expected) < 0.25
    && validation.checks?.hyperframes_zoom_pan_enabled
    && validation.checks?.tts_language_mandarin
    && existsSync(video);
  return ok ? validation : null;
}

function renderAndValidate(story, outDir, renderInputs, voiceSelection) {
  const videoName = `${story.slug}-static-v5-titlecard.mp4`;
  const video = join(outDir, videoName);
  rmSync(video, { force: true });
  console.log(`render ${story.slug}`);
  run('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${videoName}`, '--fps', '24'], {
    cwd: join(outDir, 'hyperframes'),
    stdio: 'inherit',
  });

  const duration = ffprobeDuration(video);
  const endCardName = `${story.slug}-static-v5-titlecard-endcard.jpg`;
  const endCard = join(outDir, endCardName);
  const frame005 = join(outDir, `${story.slug}-static-v5-titlecard-frame-005.jpg`);
  rmSync(endCard, { force: true });
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '5', '-i', video, '-frames:v', '1', frame005]);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, duration - endCardSeconds / 2).toFixed(3), '-i', video, '-frames:v', '1', endCard]);

  const ffprobe = ffprobeJSON(video);
  const subtitleAudit = readJSON(join(outDir, 'subtitle_ass_audit_v5.json'));
  const durationGate = readJSON(join(outDir, 'duration_gate_v5.json'));
  const html = readFileSync(join(outDir, 'hyperframes', 'index.html'), 'utf8');
  const sceneMotions = Array.from(html.matchAll(/class="scene clip"[^>]+data-motion="([^"]+)"/gu)).map((match) => match[1]);
  const checks = {
    readable_mp4: existsSync(video),
    portrait_720x1280: ffprobe.streams.some((stream) => stream.codec_type === 'video' && stream.width === 720 && stream.height === 1280),
    fps_24: ffprobe.streams.some((stream) => stream.codec_type === 'video' && String(stream.r_frame_rate || stream.avg_frame_rate) === '24/1'),
    has_audio: ffprobe.streams.some((stream) => stream.codec_type === 'audio'),
    subtitle_audit_pass: subtitleAudit.status === 'pass',
    duration_gate_pass: durationGate.status === 'pass',
    timeline_duration_delta_within_0_25s: Math.abs(Number(ffprobe.format.duration) - renderInputs.total_timeline_seconds) < 0.25,
    first_story_image_is_not_cover: renderInputs.first_story_image !== renderInputs.end_card_image,
    end_card_uses_cover: /storyPic_00001(?:_[^.]+)?\.(png|jpe?g|webp)$/iu.test(renderInputs.end_card_image),
    hyperframes_grouped_scene_count: sceneMotions.length === renderInputs.hyperframes_scene_count,
    hyperframes_zoom_pan_enabled: sceneMotions.slice(0, -1).every((motion) => motion && motion !== 'none'),
    tts_language_mandarin: voiceSelection.language === voiceLanguage,
    voice_selection_random_sticky: voiceSelection.selection_mode === 'random-sticky',
  };
  const validation = {
    version: 'static-v5-titlecard',
    revision: 'phase01-batch-grouped-motion-cmnCN-random-sticky',
    status: Object.values(checks).every(Boolean) ? 'pass' : 'fail',
    generated_at: new Date().toISOString(),
    slug: story.slug,
    title: story.title,
    video,
    end_card: endCard,
    preview_frames: [frame005],
    subtitle_audit: subtitleAudit,
    duration_gate: durationGate,
    ffprobe,
    checks,
    render_inputs: renderInputs,
    voice_selection: voiceSelection,
  };
  writeJSON(join(outDir, 'validation_v5_titlecard.json'), validation);
  return validation;
}

function writeStoryIndex(story, outDir, validation) {
  const videoName = basename(validation.video);
  const endCardName = basename(validation.end_card);
  const duration = Number(validation.ffprobe.format.duration).toFixed(1);
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(story.title)} v5 audit</title>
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
    <h1>${htmlEscape(story.title)} · static v5</h1>
    <p>${duration}s · validation ${htmlEscape(validation.status)} · subtitles ${htmlEscape(validation.subtitle_audit.status)} · duration ${htmlEscape(validation.duration_gate.status)} · grouped motion · Mandarin TTS ${htmlEscape(validation.voice_selection.language)} · voice ${htmlEscape(validation.voice_selection.voice_id)}</p>
    <video controls playsinline src="${htmlEscape(videoName)}"></video>
    <p><a href="${htmlEscape(videoName)}">open MP4</a> · <a href="validation_v5_titlecard.json">validation</a> · <a href="memoryark_static_v5_render_inputs.json">render inputs</a></p>
    <img src="${htmlEscape(endCardName)}" alt="end card">
  </main>
</body>
</html>
`;
  writeFileSync(join(outDir, 'index.html'), html);
}

function buildStory(story) {
  story.title = splitArticle(story.article_txt).title;
  const storyDir = join(outputRoot, story.slug);
  const outDir = join(storyDir, 'hyperframes-final-v5-titlecard');
  mkdirSync(outDir, { recursive: true });
  const existing = validExisting(story, outDir);
  if (existing) {
    console.log(`skip valid ${story.slug}`);
    writeStoryIndex(story, outDir, existing);
    return { story, outDir, validation: existing, skipped_render: true };
  }

  console.log(`prepare ${story.slug}`);
  const plan = generateCuePlan(story, outDir);
  const selection = pickVoice(storyDir, story.slug);
  const voice = synthesizeVoice(story, outDir, plan, selection);
  const segments = plan.cues.map((cue, index) => ({
    index: index + 1,
    file: voice.segmentFiles[index],
    text: cue.text,
    page: cue.image,
    storybook_image_page: cue.image + 1,
    image: imageForPage(story, cue.image),
    duration: Number(ffprobeDuration(voice.segmentFiles[index]).toFixed(3)),
  }));
  writeJSON(join(outDir, 'voice_segments_manifest_v5.json'), {
    provider,
    auth: 'oauth',
    capability: 'tts',
    voice_id: selection.voice_id,
    language: voiceLanguage,
    script_language: scriptLanguage,
    codec: 'mp3',
    selection_mode: 'random-sticky',
    seed: selection.seed,
    status: 'done',
    revision: 'phase01-batch-grouped-motion-cmnCN-random-sticky',
    segments,
  });

  const timeline = applyStoryTailHold(writeScriptAndMotion(story, outDir, plan, voice.segmentFiles));
  buildASS(timeline.script, outDir);
  const music = chooseMusic(story, storyDir);
  const hyperframes = buildHyperFrames(story, outDir, voice.narration, music.file, timeline.motionPlan, timeline.groupDurations);
  const renderInputs = {
    version: 'static-v5-titlecard',
    revision: 'phase01-batch-grouped-motion-cmnCN-random-sticky',
    slug: story.slug,
    title: story.title,
    phase: 'phase-01',
    source_text: story.article_txt,
    image_dir: story.storybook_dir,
    image_mapping_mode: 'storybook_cover_offset_page_plus_1',
    image_mapping_note: 'storyPic_00001 is cover/end card only; narration page N uses storyPic_(N+1).',
    cue_plan: timeline.cuePlan,
    script: timeline.script,
    subtitles: join(outDir, 'subtitles.ass'),
    motion_plan: timeline.motionPlan,
    target_seconds: targetRange,
    story_seconds: Number(timeline.storySeconds.toFixed(3)),
    total_timeline_seconds: Number(hyperframes.totalTimelineSeconds.toFixed(3)),
    end_card_seconds: endCardSeconds,
    end_card_image: coverImage(story),
    first_story_image: Array.from(timeline.groupDurations.keys())[0],
    end_card_title: story.title,
    voice: voice.narration,
    voice_id: selection.voice_id,
    voice_language: voiceLanguage,
    script_language: scriptLanguage,
    voice_selection_mode: 'random-sticky',
    voice_candidates: voiceCandidates,
    voice_seed: selection.seed,
    voice_segments_concat: voice.concatFile,
    inter_cue_pause_seconds: 0,
    story_tail_hold_seconds: timeline.storyTailHoldSeconds,
    music: music.file,
    music_selection: join(storyDir, 'music', 'music_selection.json'),
    bgm_volume: bgmVolume,
    bgm_loop: true,
    motion_amplitude: motionAmplitude,
    hyperframes_scene_count: hyperframes.sceneGroups.length,
    hyperframes_story_scene_count: hyperframes.sceneGroups.length - 1,
    hyperframes_scene_grouping: 'consecutive-image-groups',
    final_fade_seconds: 0,
    title_card_position: 'end',
  };
  writeJSON(join(outDir, 'memoryark_static_v5_render_inputs.json'), renderInputs);
  writeJSON(join(outDir, 'duration_gate_v5.json'), {
    target_seconds: targetRange,
    story_seconds: Number(timeline.storySeconds.toFixed(3)),
    total_seconds: Number(hyperframes.totalTimelineSeconds.toFixed(3)),
    cue_count: plan.cues.length,
    hyperframes_scene_count: hyperframes.sceneGroups.length,
    status: hyperframes.totalTimelineSeconds >= targetRange[0] && hyperframes.totalTimelineSeconds <= targetRange[1] ? 'pass' : 'fail',
  });
  const validation = prepareOnly ? {
    status: 'prepared',
    slug: story.slug,
    title: story.title,
    render_inputs: renderInputs,
    duration_gate: readJSON(join(outDir, 'duration_gate_v5.json')),
    subtitle_audit: readJSON(join(outDir, 'subtitle_ass_audit_v5.json')),
    video: join(outDir, `${story.slug}-static-v5-titlecard.mp4`),
    end_card: join(outDir, `${story.slug}-static-v5-titlecard-endcard.jpg`),
  } : renderAndValidate(story, outDir, renderInputs, selection);
  if (!prepareOnly) writeStoryIndex(story, outDir, validation);
  return { story, outDir, validation };
}

function writeGallery(results, skipped) {
  rmSync(galleryDir, { recursive: true, force: true });
  mkdirSync(galleryDir, { recursive: true });
  const cards = [];
  for (const result of results) {
    const linkName = result.story.slug;
    symlinkSync(result.outDir, join(galleryDir, linkName), 'dir');
    const validation = result.validation;
    const duration = validation.ffprobe?.format?.duration ? `${Number(validation.ffprobe.format.duration).toFixed(1)}s` : validation.status;
    const videoName = basename(validation.video || `${linkName}-static-v5-titlecard.mp4`);
    const endCardName = basename(validation.end_card || `${linkName}-static-v5-titlecard-endcard.jpg`);
    cards.push(`      <article>
        <h2>${htmlEscape(result.story.title)}</h2>
        <p>${htmlEscape(duration)} · validation ${htmlEscape(validation.status)} · subtitles ${htmlEscape(validation.subtitle_audit?.status || '')} · duration ${htmlEscape(validation.duration_gate?.status || '')} · voice ${htmlEscape(validation.voice_selection?.voice_id || '')} · <a href="${linkName}/index.html">detail</a> · <a href="${linkName}/${htmlEscape(videoName)}">mp4</a></p>
        <video controls playsinline preload="metadata" src="${linkName}/${htmlEscape(videoName)}"></video>
        <img src="${linkName}/${htmlEscape(endCardName)}" alt="${htmlEscape(result.story.title)} end card">
      </article>`);
  }
  const skippedHTML = skipped.length > 0
    ? `<section><h2>Skipped</h2><ul>${skipped.map((item) => `<li>${htmlEscape(item.slug)}: ${htmlEscape((item.notes || []).join('; ') || item.status)}</li>`).join('')}</ul></section>`
    : '';
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>MemoryArk phase01 static v5 titlecard audit</title>
  <style>
    body { margin: 0; background: #10130f; color: #f4f0e8; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1280px; margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 20px; font-size: 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 22px; }
    article { border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 14px; background: rgba(255,255,255,.04); }
    h2 { margin: 0 0 6px; font-size: 18px; }
    p, li { color: #c7c0b5; }
    p { margin: 0 0 12px; }
    video, img { width: 100%; display: block; background: #000; }
    img { margin-top: 12px; border: 1px solid rgba(255,255,255,.14); }
    a { color: #f7d58a; }
  </style>
</head>
<body>
  <main>
    <h1>MemoryArk phase01 static v5 titlecard audit</h1>
    <section class="grid">
${cards.join('\n')}
    </section>
    ${skippedHTML}
  </main>
</body>
</html>
`;
  writeFileSync(join(galleryDir, 'index.html'), html);
  mkdirSync(join(home, 'miniserve-share'), { recursive: true });
  const shareLink = join(home, 'miniserve-share', 'memoryark-phase01-v5-titlecard-audit');
  rmSync(shareLink, { recursive: true, force: true });
  symlinkSync(galleryDir, shareLink, 'dir');
}

const inventory = readJSON(inventoryPath);
let stories = inventory.items.filter((item) => item.status === 'ready' && item.article_txt && item.storybook_dir);
if (onlySlug) stories = stories.filter((story) => story.slug === onlySlug);
if (limit > 0) stories = stories.slice(0, limit);
const skipped = inventory.items.filter((item) => item.status !== 'ready' || !item.article_txt || !item.storybook_dir);

const results = [];
for (const story of stories) {
  const result = buildStory({ ...story });
  results.push(result);
}
writeGallery(results, skipped);
writeJSON(join(root, 'outputs/memory-ark-phase01-production-inventory/phase01_batch_v5_titlecard_manifest.json'), {
  generated_at: new Date().toISOString(),
  phase: 'phase-01',
  version: 'static-v5-titlecard',
  revision: 'phase01-batch-grouped-motion-cmnCN-random-sticky',
  gallery_dir: galleryDir,
  gallery_url: galleryURL,
  target_seconds: targetRange,
  ready_count: stories.length,
  skipped_count: skipped.length,
  items: results.map((result) => ({
    slug: result.story.slug,
    title: result.story.title,
    out_dir: result.outDir,
    video: result.validation.video,
    status: result.validation.status,
    duration: result.validation.ffprobe?.format?.duration || null,
    voice_id: result.validation.voice_selection?.voice_id || null,
    voice_language: result.validation.voice_selection?.language || voiceLanguage,
  })),
  skipped,
});
console.log(JSON.stringify({
  status: 'done',
  gallery_url: galleryURL,
  built: results.length,
  skipped: skipped.length,
  failures: results.filter((result) => result.validation.status !== 'pass').map((result) => result.story.slug),
}, null, 2));
