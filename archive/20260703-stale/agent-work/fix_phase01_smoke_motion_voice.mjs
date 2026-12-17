import {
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
const home = '/Users/baochen10luo';
const slug = 'memoryark-phase01-gu-shimu';
const title = '不虛此生｜顧師母的故事';
const phase = 'phase-01';
const storyDir = join(root, 'outputs/memory-ark-phase01-static-v1', slug);
const outDir = join(storyDir, 'hyperframes-final-v5-titlecard');
const sourceStory = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01/stories/1_陳保羅_不虛此生｜顧師母的故事/storybook/article.txt';
const imageDir = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01/stories/1_陳保羅_不虛此生｜顧師母的故事/storybook';
const targetRange = [150, 180];
const endCardSeconds = 3;
const bgmVolume = 0.32;
const motionAmplitude = 0.22;
const motionCycle = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];
const voiceCandidates = ['ara', 'eve'];
const voiceLanguage = 'cmn-CN';
const galleryDir = join(root, 'outputs/memory-ark-phase01-v5-titlecard-audit');
const galleryURL = 'http://127.0.0.1:38080/memoryark-phase01-v5-titlecard-audit/index.html';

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

function readJSON(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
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

function quoteConcatPath(file) {
  return String(file).replaceAll("'", "'\\''");
}

function storyImages() {
  return readdirSync(imageDir)
    .filter((file) => /^storyPic_\d+\.png$/u.test(file))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((file) => join(imageDir, file));
}

function selectRandomStickyVoice() {
  const seed = Date.now();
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
  const pickedID = typeof picked.voice === 'string' ? picked.voice : picked.voice?.id;
  if (!voiceCandidates.includes(pickedID)) {
    throw new Error(`unexpected picked voice: ${stdout}`);
  }
  return { voiceId: pickedID, seed };
}

function synthesizeVoice(cues, voiceId) {
  const voiceDir = join(outDir, 'voice_segments');
  mkdirSync(voiceDir, { recursive: true });
  const segments = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    const segment = join(voiceDir, `voice_${String(i + 1).padStart(3, '0')}_${voiceId}_cmnCN.mp3`);
    console.log(`tts ${i + 1}/${cues.length} ${voiceId} ${voiceLanguage}: ${cue.narration}`);
    run('./shand', [
      'xai',
      'voice',
      'probe',
      '--voice',
      voiceId,
      '--language',
      voiceLanguage,
      '--codec',
      'mp3',
      '--text',
      cue.narration,
      '--output',
      segment,
    ], { stdio: 'inherit' });
    writeFileSync(`${segment}.txt`, `${cue.narration}\n`);
    segments.push({
      index: i + 1,
      file: segment,
      text: cue.narration,
      page: cue.source_page,
      storybook_image_page: cue.storybook_image_page,
      image: cue.image,
      duration: Number(ffprobeDuration(segment).toFixed(3)),
    });
  }

  const concatFile = join(outDir, 'voice_segments_v5.ffconcat');
  writeFileSync(concatFile, [
    'ffconcat version 1.0',
    ...segments.map((segment) => `file '${quoteConcatPath(segment.file)}'`),
  ].join('\n') + '\n');

  const narration = join(outDir, `narration_xai_${voiceId}_cmnCN_v5.mp3`);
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
  return { narration, segments, concatFile };
}

function writeCueScriptMotion(cues, segments) {
  const updatedCues = [];
  let t = 0;
  for (let i = 0; i < cues.length; i += 1) {
    const segment = segments[i];
    const start = t;
    const end = t + segment.duration;
    updatedCues.push({
      ...cues[i],
      scene: i + 1,
      start,
      end,
      voice_segment: segment.file,
      voice_duration: segment.duration,
    });
    t = end;
  }

  const groupDurations = new Map();
  const groupPages = new Map();
  for (const cue of updatedCues) {
    groupDurations.set(cue.image, (groupDurations.get(cue.image) || 0) + (cue.end - cue.start));
    groupPages.set(cue.image, cue.storybook_image_page);
  }

  let currentImage = '';
  let offset = 0;
  const scriptLines = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration'];
  const motionLines = ['image\tmotion\tmotion_group_duration'];
  const motionByImage = new Map();
  for (const [image, duration] of groupDurations.entries()) {
    const page = groupPages.get(image) || Number(basename(image).match(/_(\d+)\.png$/u)?.[1] || 2);
    const sourcePage = Math.max(1, page - 1);
    const motion = motionCycle[(sourcePage - 1) % motionCycle.length];
    motionByImage.set(image, motion);
    motionLines.push([image, motion, duration.toFixed(3)].join('\t'));
  }
  for (const cue of updatedCues) {
    if (cue.image !== currentImage) {
      currentImage = cue.image;
      offset = 0;
    }
    const duration = cue.end - cue.start;
    scriptLines.push([
      cue.scene,
      cue.start.toFixed(3),
      cue.end.toFixed(3),
      cue.image,
      motionByImage.get(cue.image) || 'none',
      offset.toFixed(3),
      (groupDurations.get(cue.image) || duration).toFixed(3),
      cue.narration,
    ].join('\t'));
    offset += duration;
  }

  const cuePlan = join(outDir, 'cue_plan_v5.json');
  const script = join(outDir, 'script_v5.tsv');
  const motionPlan = join(outDir, 'motion_plan_v5.tsv');
  writeFileSync(cuePlan, `${JSON.stringify(updatedCues, null, 2)}\n`);
  writeFileSync(script, `${scriptLines.join('\n')}\n`);
  writeFileSync(motionPlan, `${motionLines.join('\n')}\n`);
  return { cuePlan, script, motionPlan, groupDurations, storySeconds: t };
}

function writeASS(script) {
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
  ], { stdio: 'inherit' });
}

function writeHyperFrames(narration, motionPlan, groupDurations) {
  const images = storyImages();
  const endCardImage = images[0];
  const groups = Array.from(groupDurations.entries()).map(([image, duration]) => ({ image, duration }));
  groups.push({ image: endCardImage, duration: endCardSeconds });
  const music = join(storyDir, 'music', 'jamendo_1504033.mp3');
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
    title,
    outDir,
    ...groups.map((group) => `${group.image}:${group.duration.toFixed(3)}`),
  ], { stdio: 'inherit' });
  return {
    music,
    endCardImage,
    totalTimelineSeconds: groups.reduce((sum, group) => sum + group.duration, 0),
    sceneGroups: groups,
  };
}

function renderAndValidate(renderInputs, voiceSelection) {
  const videoName = `${slug}-static-v5-titlecard.mp4`;
  const video = join(outDir, videoName);
  rmSync(video, { force: true });
  run('npx', ['--yes', 'hyperframes@0.6.55', 'render', '--output', `../${videoName}`, '--fps', '24'], {
    cwd: join(outDir, 'hyperframes'),
    stdio: 'inherit',
  });

  const endCardName = `${slug}-static-v5-titlecard-endcard.jpg`;
  const endCard = join(outDir, endCardName);
  const frame005 = join(outDir, `${slug}-static-v5-titlecard-frame-005.jpg`);
  const frame080 = join(outDir, `${slug}-static-v5-titlecard-frame-080.jpg`);
  const duration = ffprobeDuration(video);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '5', '-i', video, '-frames:v', '1', frame005]);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', '80', '-i', video, '-frames:v', '1', frame080]);
  run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, duration - endCardSeconds / 2).toFixed(3), '-i', video, '-frames:v', '1', endCard]);

  const ffprobe = ffprobeJSON(video);
  const subtitleAudit = readJSON(join(outDir, 'subtitle_ass_audit_v5.json'));
  const durationGate = readJSON(join(outDir, 'duration_gate_v5.json'));
  const html = readFileSync(join(outDir, 'hyperframes', 'index.html'), 'utf8');
  const sceneMatches = Array.from(html.matchAll(/class="scene clip"[^>]+data-motion="([^"]+)"/gu)).map((match) => match[1]);
  const checks = {
    readable_mp4: existsSync(video),
    portrait_720x1280: ffprobe.streams.some((stream) => stream.codec_type === 'video' && stream.width === 720 && stream.height === 1280),
    fps_24: ffprobe.streams.some((stream) => stream.codec_type === 'video' && String(stream.r_frame_rate || stream.avg_frame_rate) === '24/1'),
    has_audio: ffprobe.streams.some((stream) => stream.codec_type === 'audio'),
    subtitle_audit_pass: subtitleAudit.status === 'pass',
    duration_gate_pass: durationGate.status === 'pass',
    timeline_duration_delta_within_0_25s: Math.abs(duration - renderInputs.total_timeline_seconds) < 0.25,
    first_story_image_is_not_cover: renderInputs.first_story_image !== renderInputs.end_card_image,
    end_card_uses_cover: /storyPic_00001\.png$/u.test(renderInputs.end_card_image),
    hyperframes_grouped_scene_count: sceneMatches.length === renderInputs.hyperframes_scene_count,
    hyperframes_zoom_pan_enabled: sceneMatches.slice(0, -1).every((motion) => motion && motion !== 'none'),
    tts_language_mandarin: voiceSelection.language === voiceLanguage,
    voice_selection_random_sticky: voiceSelection.selection_mode === 'random-sticky',
  };
  const validation = {
    version: 'static-v5-titlecard',
    revision: 'r3-grouped-motion-cmnCN-random-sticky',
    status: Object.values(checks).every(Boolean) ? 'pass' : 'fail',
    generated_at: new Date().toISOString(),
    slug,
    title,
    video,
    end_card: endCard,
    preview_frames: [frame005, frame080],
    subtitle_audit: subtitleAudit,
    duration_gate: durationGate,
    ffprobe,
    checks,
    render_inputs: renderInputs,
    voice_selection: voiceSelection,
  };
  writeFileSync(join(outDir, 'validation_v5_titlecard.json'), `${JSON.stringify(validation, null, 2)}\n`);
  return { validation, videoName, endCardName };
}

function writeStoryIndex(videoName, endCardName, validation) {
  const duration = Number(validation.ffprobe.format.duration).toFixed(1);
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(title)} v5 audit</title>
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
    <h1>${htmlEscape(title)} · static v5</h1>
    <p>${duration}s · validation ${htmlEscape(validation.status)} · subtitles ${htmlEscape(validation.subtitle_audit.status)} · duration ${htmlEscape(validation.duration_gate.status)} · grouped HyperFrames motion · Mandarin TTS ${htmlEscape(validation.voice_selection.language)} · voice ${htmlEscape(validation.voice_selection.voice_id)}</p>
    <video controls playsinline src="${htmlEscape(videoName)}"></video>
    <p><a href="${htmlEscape(videoName)}">open MP4</a> · <a href="validation_v5_titlecard.json">validation</a> · <a href="memoryark_static_v5_render_inputs.json">render inputs</a></p>
    <img src="${htmlEscape(endCardName)}" alt="end card">
  </main>
</body>
</html>
`;
  writeFileSync(join(outDir, 'index.html'), html);
}

function writeGallery(videoName, endCardName, validation) {
  rmSync(galleryDir, { recursive: true, force: true });
  mkdirSync(galleryDir, { recursive: true });
  symlinkSync(outDir, join(galleryDir, slug), 'dir');
  const duration = Number(validation.ffprobe.format.duration).toFixed(1);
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
    p { margin: 0 0 12px; color: #c7c0b5; }
    video, img { width: 100%; display: block; background: #000; }
    img { margin-top: 12px; border: 1px solid rgba(255,255,255,.14); }
    a { color: #f7d58a; }
  </style>
</head>
<body>
  <main>
    <h1>MemoryArk phase01 static v5 titlecard audit</h1>
    <section class="grid">
      <article>
        <h2>${htmlEscape(title)}</h2>
        <p>${duration}s · validation ${htmlEscape(validation.status)} · subtitles ${htmlEscape(validation.subtitle_audit.status)} · duration ${htmlEscape(validation.duration_gate.status)} · grouped motion · Mandarin TTS · random-sticky voice ${htmlEscape(validation.voice_selection.voice_id)} · <a href="${slug}/index.html">detail</a> · <a href="${slug}/${htmlEscape(videoName)}">mp4</a></p>
        <video controls playsinline preload="metadata" src="${slug}/${htmlEscape(videoName)}"></video>
        <img src="${slug}/${htmlEscape(endCardName)}" alt="${htmlEscape(title)} end card">
      </article>
    </section>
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

function writeSmokeManifest(validation) {
  const manifestPath = join(root, 'outputs/memory-ark-phase01-production-inventory/phase01_smoke_test_manifest.json');
  const manifest = existsSync(manifestPath) ? readJSON(manifestPath) : {};
  const duration = Number(validation.ffprobe.format.duration);
  const next = {
    ...manifest,
    updated_at: new Date().toISOString(),
    revision: 'r3-grouped-motion-cmnCN-random-sticky',
    phase,
    slug,
    title,
    source_story: sourceStory,
    output_dir: outDir,
    final_mp4: validation.video,
    gallery_url: galleryURL,
    detail_url: 'http://127.0.0.1:38080/memoryark-phase01-v5-titlecard-audit/memoryark-phase01-gu-shimu/index.html',
    validation: {
      status: validation.status,
      duration_delta_seconds: Number((duration - validation.render_inputs.total_timeline_seconds).toFixed(6)),
      checks: validation.checks,
    },
    voice_selection: validation.voice_selection,
    notes: [
      'R3 rebuilds HyperFrames as grouped image scenes so zoom/pan motion spans each story image.',
      'TTS regenerated with language cmn-CN while keeping Traditional Chinese narration text.',
      'Voice selection is random-sticky per video and recorded in metadata.',
      'storybook storyPic_00001 remains cover/end card only; narration starts on storyPic_00002.',
    ],
  };
  writeFileSync(manifestPath, `${JSON.stringify(next, null, 2)}\n`);
}

const cues = readJSON(join(outDir, 'cue_plan_v5.json'));
const { voiceId, seed } = selectRandomStickyVoice();
const voiceSelection = {
  provider: 'xai-oauth',
  auth: 'oauth',
  capability: 'tts',
  selection_mode: 'random-sticky',
  candidates: voiceCandidates,
  seed,
  voice_id: voiceId,
  language: voiceLanguage,
  script_language: 'zh-Hant',
  codec: 'mp3',
  selected_at: new Date().toISOString(),
  status: 'done',
  note: 'Random-sticky per video; Mandarin pronunciation requested with cmn-CN while narration text remains Traditional Chinese.',
};
writeFileSync(join(storyDir, 'voice_selection.json'), `${JSON.stringify(voiceSelection, null, 2)}\n`);

const { narration, segments, concatFile } = synthesizeVoice(cues, voiceId);
writeFileSync(join(outDir, 'voice_segments_manifest_v5.json'), `${JSON.stringify({
  provider: 'xai-oauth',
  auth: 'oauth',
  capability: 'tts',
  voice_id: voiceId,
  language: voiceLanguage,
  script_language: 'zh-Hant',
  codec: 'mp3',
  selection_mode: 'random-sticky',
  seed,
  status: 'done',
  revision: 'r3-grouped-motion-cmnCN-random-sticky',
  segments,
}, null, 2)}\n`);

const { cuePlan, script, motionPlan, groupDurations, storySeconds } = writeCueScriptMotion(cues, segments);
writeASS(script);
const hyperframes = writeHyperFrames(narration, motionPlan, groupDurations);
const renderInputs = {
  version: 'static-v5-titlecard',
  revision: 'r3-grouped-motion-cmnCN-random-sticky',
  slug,
  title,
  phase,
  source_text: sourceStory,
  image_dir: imageDir,
  image_mapping_mode: 'storybook_cover_offset_page_plus_1',
  image_mapping_note: 'storyPic_00001 is cover/end card only; narration page N uses storyPic_(N+1).',
  cue_plan: cuePlan,
  script,
  subtitles: join(outDir, 'subtitles.ass'),
  motion_plan: motionPlan,
  target_seconds: targetRange,
  story_seconds: Number(storySeconds.toFixed(3)),
  total_timeline_seconds: Number(hyperframes.totalTimelineSeconds.toFixed(3)),
  end_card_seconds: endCardSeconds,
  end_card_image: hyperframes.endCardImage,
  first_story_image: Array.from(groupDurations.keys())[0],
  end_card_title: title,
  voice: narration,
  voice_id: voiceId,
  voice_language: voiceLanguage,
  script_language: 'zh-Hant',
  voice_selection_mode: 'random-sticky',
  voice_candidates: voiceCandidates,
  voice_seed: seed,
  voice_segments_concat: concatFile,
  inter_cue_pause_seconds: 0,
  music: hyperframes.music,
  bgm_volume: bgmVolume,
  bgm_loop: true,
  motion_amplitude: motionAmplitude,
  hyperframes_scene_count: hyperframes.sceneGroups.length,
  hyperframes_story_scene_count: hyperframes.sceneGroups.length - 1,
  hyperframes_scene_grouping: 'consecutive-image-groups',
  final_fade_seconds: 0,
  title_card_position: 'end',
};
writeFileSync(join(outDir, 'memoryark_static_v5_render_inputs.json'), `${JSON.stringify(renderInputs, null, 2)}\n`);
writeFileSync(join(outDir, 'duration_gate_v5.json'), `${JSON.stringify({
  target_seconds: targetRange,
  story_seconds: Number(storySeconds.toFixed(3)),
  total_seconds: Number(hyperframes.totalTimelineSeconds.toFixed(3)),
  cue_count: cues.length,
  hyperframes_scene_count: hyperframes.sceneGroups.length,
  status: hyperframes.totalTimelineSeconds >= targetRange[0] && hyperframes.totalTimelineSeconds <= targetRange[1] ? 'pass' : 'fail',
}, null, 2)}\n`);

const { validation, videoName, endCardName } = renderAndValidate(renderInputs, voiceSelection);
writeStoryIndex(videoName, endCardName, validation);
writeGallery(videoName, endCardName, validation);
writeSmokeManifest(validation);

console.log(JSON.stringify({
  status: validation.status,
  voice_id: voiceId,
  voice_language: voiceLanguage,
  final_mp4: validation.video,
  duration: validation.ffprobe.format.duration,
  checks: validation.checks,
  gallery_url: galleryURL,
}, null, 2));
