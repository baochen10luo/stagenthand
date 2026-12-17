import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const SOURCE_ROOT = 'outputs/memory-ark-phase02-static-v1';
const OUTPUT_ROOT = 'outputs/memory-ark-phase02-i2v-v1';
const MAX_CONCURRENCY = Number(process.env.I2V_CONCURRENCY || 4);
const CREATE_REQUEST_SPACING_MS = Number(process.env.I2V_CREATE_SPACING_MS || 1300);
const MAX_GENERATION_ATTEMPTS = Number(process.env.I2V_MAX_ATTEMPTS || 4);
const MIN_DURATION = 4;
const SPLIT_THRESHOLD = 15;
const MULTI_SPLIT_THRESHOLD = 25;
const LONG_PART_SECONDS = 10;
const FORCE_SPLIT_FILE = '.agent-work/phase02_i2v_force_split.json';
let nextCreateRequestAt = 0;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function existsNonEmpty(file) {
  try {
    return fs.statSync(file).size > 0;
  } catch {
    return false;
  }
}

function readTSV(file) {
  const [header, ...lines] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const keys = header.split('\t');
  return lines.filter(Boolean).map((line) => {
    const values = line.split('\t');
    return Object.fromEntries(keys.map((key, i) => [key, values[i] ?? '']));
  });
}

function findLatestV5Dir(slugDir) {
  return fs.readdirSync(slugDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('hyperframes-final-') && entry.name.includes('v5'))
    .map((entry) => path.join(slugDir, entry.name))
    .sort()
    .at(-1);
}

function findFirstFile(dir, patterns) {
  if (!fs.existsSync(dir)) return '';
  const files = fs.readdirSync(dir).map((name) => path.join(dir, name));
  for (const pattern of patterns) {
    const found = files.find((file) => pattern.test(path.basename(file)));
    if (found) return found;
  }
  return '';
}

function readForceSplit() {
  if (!fs.existsSync(FORCE_SPLIT_FILE)) return {};
  return JSON.parse(fs.readFileSync(FORCE_SPLIT_FILE, 'utf8'));
}

function generationDuration(duration) {
  return Math.max(MIN_DURATION, Math.ceil(duration));
}

function sceneBase(index) {
  return `scene_${String(index).padStart(3, '0')}`;
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function runCommand(command, args, stdoutFile, stderrFile) {
  ensureDir(path.dirname(stdoutFile));
  ensureDir(path.dirname(stderrFile));
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: process.cwd(), env: process.env });
    const out = fs.createWriteStream(stdoutFile);
    const err = fs.createWriteStream(stderrFile);
    child.stdout.pipe(out);
    child.stderr.pipe(err);
    child.on('close', (code) => {
      out.end();
      err.end();
      resolve({ code });
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquireCreateSlot() {
  const now = Date.now();
  const waitMs = Math.max(0, nextCreateRequestAt - now);
  nextCreateRequestAt = Math.max(now, nextCreateRequestAt) + CREATE_REQUEST_SPACING_MS;
  if (waitMs > 0) await sleep(waitMs);
}

function stderrText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function isRetryableGenerationFailure(stderr) {
  return /HTTP 429|resource-exhausted|Too many requests|timed out waiting/i.test(stderr);
}

function isQuotaFailure(stderr) {
  return /HTTP 403|permission-denied|used all available credits|monthly spending limit/i.test(stderr);
}

function buildTitlePlan(slugDir) {
  const slug = path.basename(slugDir);
  const forceSplit = readForceSplit();
  const forceSplitScenes = new Set(forceSplit[slug] || []);
  const hfDir = findLatestV5Dir(slugDir);
  if (!hfDir) throw new Error(`${slug}: missing v5 HyperFrames directory`);

  const outDir = path.join(OUTPUT_ROOT, slug);
  for (const sub of [
    'i2v_v1',
    'i2v_tailframes',
    'i2v_logs',
    'review',
    'hyperframes_i2v_v1_preview/assets/videos',
    'hyperframes_i2v_v1_preview/assets/audio',
    'hyperframes_i2v_v1_preview/snapshots',
  ]) ensureDir(path.join(outDir, sub));

  const motionFile = findFirstFile(hfDir, [/^motion_plan_v5_clean\.tsv$/, /^motion_plan_v5\.tsv$/]);
  const scriptFile = findFirstFile(hfDir, [/^script_v5_clean\.tsv$/, /^script_v5\.tsv$/]);
  if (!motionFile) throw new Error(`${slug}: missing motion_plan_v5.tsv`);
  if (!scriptFile) throw new Error(`${slug}: missing script_v5.tsv`);

  const motionRows = readTSV(motionFile).map((row, index) => ({
    index: index + 1,
    image: row.image,
    duration: Number(row.motion_group_duration),
  }));
  const scriptRows = readTSV(scriptFile);
  const narrationByImage = new Map();
  for (const row of scriptRows) {
    if (!narrationByImage.has(row.image)) narrationByImage.set(row.image, []);
    narrationByImage.get(row.image).push(row.narration || row.subtitle || '');
  }

  const planLines = ['item\ttimeline_duration\tgeneration_duration\tinput_image\toutput\tmode\tnote'];
  const prompts = {};
  const tasks = [];

  for (const row of motionRows) {
    if (!existsNonEmpty(row.image)) throw new Error(`${slug}: missing source image ${row.image}`);
    const base = sceneBase(row.index);
    const story = (narrationByImage.get(row.image) || []).filter(Boolean).join(' ');
    const storyHint = story ? ` Story beat: ${story}` : '';
    const directPrompt = `Preserve the exact first frame composition and all character identity, clothing, setting, lighting, and soft Taiwanese family-memory painterly style, 9:16 framing.${storyHint} Subtle natural motion only: gentle breathing, tiny hand or eye movement when appropriate, soft light drift, small environmental motion, and very slow camera drift. No redesign, no new people, no extra limbs or hands, no text, no logos, no watermark.`;
    const chainPrompt = `Continue from this exact frame without redesign. Preserve the same character identity, clothing, setting, lighting, composition, and soft Taiwanese family-memory painterly style.${storyHint} Subtle natural motion only: gentle breathing, tiny hand or eye movement when appropriate, soft light drift, small environmental motion, and very slow camera drift. No new people, no extra limbs or hands, no text, no logos, no watermark.`;

    const addTask = (item, timelineDuration, generationDuration, inputImage, output, mode, note, prompt, dependsOn = '') => {
      planLines.push([
        item,
        timelineDuration.toFixed(3),
        String(generationDuration),
        inputImage,
        output,
        mode,
        note,
      ].join('\t'));
      prompts[item] = prompt;
      tasks.push({
        slug,
        outDir,
        item,
        timelineDuration,
        generationDuration,
        inputImage,
        output,
        mode,
        note,
        prompt,
        dependsOn,
      });
    };

    const forceSplitScene = forceSplitScenes.has(base);
    if (row.duration > SPLIT_THRESHOLD || forceSplitScene) {
      let partDurations;
      if (row.duration <= SPLIT_THRESHOLD || row.duration <= MULTI_SPLIT_THRESHOLD) {
        const first = Math.min(LONG_PART_SECONDS, Math.round((row.duration / 2) * 1000) / 1000);
        partDurations = [first, Math.round((row.duration - first) * 1000) / 1000];
      } else {
        partDurations = [];
        let remaining = Math.round(row.duration * 1000) / 1000;
        while (remaining > SPLIT_THRESHOLD) {
          partDurations.push(LONG_PART_SECONDS);
          remaining = Math.round((remaining - LONG_PART_SECONDS) * 1000) / 1000;
        }
        if (remaining > 0) partDurations.push(remaining);
      }
      let previousPart = '';
      for (let i = 0; i < partDurations.length; i += 1) {
        const partNumber = String(i + 1).padStart(2, '0');
        const item = `${base}_part${partNumber}`;
        const input = i === 0 ? row.image : path.join(outDir, 'i2v_tailframes', `${previousPart}_tail.png`);
        const output = path.join(outDir, 'i2v_v1', `${item}.mp4`);
        addTask(
          item,
          partDurations[i],
          generationDuration(partDurations[i]),
          input,
          output,
          'chain',
          i === 0 ? `part ${partNumber} of ${base}` : `continue ${base} from ${previousPart} tail frame`,
          i === 0 ? directPrompt : chainPrompt,
          previousPart,
        );
        previousPart = item;
      }
    } else {
      addTask(base, row.duration, generationDuration(row.duration), row.image, path.join(outDir, 'i2v_v1', `${base}.mp4`), 'direct', `full ${base}`, directPrompt);
    }
  }

  fs.writeFileSync(path.join(outDir, 'i2v_v1_plan.tsv'), `${planLines.join('\n')}\n`);
  fs.writeFileSync(path.join(outDir, 'i2v_v1_prompts.json'), `${JSON.stringify(prompts, null, 2)}\n`);

  return {
    slug,
    slugDir,
    hfDir,
    outDir,
    motionFile,
    scriptFile,
    subtitleFile: findFirstFile(hfDir, [/^subtitles_v5_clean\.ass$/, /^subtitles\.ass$/]),
    voiceFile: findFirstFile(hfDir, [/^narration_.*_v5_clean\.mp3$/, /^narration_.*_v5\.mp3$/]),
    musicFile: findFirstFile(path.join(slugDir, 'music'), [/\.mp3$/]),
    tasks,
  };
}

async function extractTail(task) {
  if (!/_part\d+$/.test(task.item)) return;
  const tail = path.join(task.outDir, 'i2v_tailframes', `${task.item}_tail.png`);
  if (existsNonEmpty(tail)) return;
  const stdout = path.join(task.outDir, 'i2v_logs', `${task.item}_tail.stdout.log`);
  const stderr = path.join(task.outDir, 'i2v_logs', `${task.item}_tail.stderr.log`);
  const result = await runCommand('ffmpeg', ['-y', '-sseof', '-0.08', '-i', task.output, '-map', '0:v:0', '-frames:v', '1', tail], stdout, stderr);
  if (result.code !== 0 || !existsNonEmpty(tail)) {
    throw new Error(`${task.slug}/${task.item}: tail extraction failed; see ${stderr}`);
  }
}

async function runTask(task) {
  const stdout = path.join(task.outDir, 'i2v_logs', `${task.item}.stdout.json`);
  const stderr = path.join(task.outDir, 'i2v_logs', `${task.item}.stderr.log`);
  if (existsNonEmpty(task.output)) {
    await extractTail(task);
    return { id: task.item, slug: task.slug, status: 'skipped', mode: task.mode, output: task.output };
  }
  if (!existsNonEmpty(task.inputImage)) {
    throw new Error(`${task.slug}/${task.item}: missing input image ${task.inputImage}`);
  }
  const startedAt = new Date().toISOString();
  let lastCode = 0;
  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
    await acquireCreateSlot();
    const attemptStdout = attempt === 1 ? stdout : stdout.replace(/\.stdout\.json$/, `.attempt${attempt}.stdout.json`);
    const attemptStderr = attempt === 1 ? stderr : stderr.replace(/\.stderr\.log$/, `.attempt${attempt}.stderr.log`);
    const args = [
      'xai', 'video', 'i2v',
      '--image', task.inputImage,
      '--prompt', task.prompt,
      '--duration', String(task.generationDuration),
      '--aspect-ratio', '9:16',
      '--resolution', '720p',
      '--output', task.output,
    ];
    console.log(`[start] ${task.slug}/${task.item} duration=${task.generationDuration} attempt=${attempt}`);
    const result = await runCommand('./shand', args, attemptStdout, attemptStderr);
    lastCode = result.code;
    if (result.code === 0 && existsNonEmpty(task.output)) {
      if (attempt !== 1) {
        fs.copyFileSync(attemptStdout, stdout);
        fs.copyFileSync(attemptStderr, stderr);
      }
      break;
    }
    const errText = stderrText(attemptStderr);
    if (isQuotaFailure(errText)) {
      const error = new Error(`${task.slug}/${task.item}: provider_quota_exhausted; see ${attemptStderr}`);
      error.providerQuotaExhausted = true;
      throw error;
    }
    if (attempt >= MAX_GENERATION_ATTEMPTS || !isRetryableGenerationFailure(errText)) {
      throw new Error(`${task.slug}/${task.item}: generation failed exit=${result.code}; see ${attemptStderr}`);
    }
    const backoff = Math.min(60000, 5000 * attempt * attempt);
    console.log(`[retry] ${task.slug}/${task.item} after ${backoff}ms due to retryable failure`);
    await sleep(backoff);
  }
  if (!existsNonEmpty(task.output)) {
    throw new Error(`${task.slug}/${task.item}: generation failed exit=${lastCode}; output missing ${task.output}`);
  }
  await extractTail(task);
  let stdoutJSON = {};
  try {
    stdoutJSON = JSON.parse(fs.readFileSync(stdout, 'utf8'));
  } catch {}
  console.log(`[done] ${task.slug}/${task.item}`);
  return {
    id: task.item,
    slug: task.slug,
    status: 'ok',
    mode: task.mode,
    input_image: task.inputImage,
    output: task.output,
    generation_duration: task.generationDuration,
    request_id: stdoutJSON.request_id,
    stdout,
    stderr,
    started_at: startedAt,
    ended_at: new Date().toISOString(),
  };
}

function writeBatchManifest(titles, results, status = 'running') {
  const manifest = {
    status,
    source_root: SOURCE_ROOT,
    output_root: OUTPUT_ROOT,
    max_concurrency: MAX_CONCURRENCY,
    updated_at: new Date().toISOString(),
    titles: titles.map((title) => ({
      slug: title.slug,
      source: title.hfDir,
      output: title.outDir,
      tasks: title.tasks.length,
      completed: results.filter((result) => result.slug === title.slug && ['ok', 'skipped'].includes(result.status)).length,
    })),
    results,
  };
  ensureDir(OUTPUT_ROOT);
  fs.writeFileSync(path.join(OUTPUT_ROOT, 'batch_i2v_v1_run_summary.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

function writeTitleSummary(title, results) {
  const titleResults = results.filter((result) => result.slug === title.slug);
  const done = titleResults.filter((result) => ['ok', 'skipped'].includes(result.status)).length;
  fs.writeFileSync(path.join(title.outDir, 'i2v_v1_run_summary.json'), `${JSON.stringify({
    status: done === title.tasks.length ? 'ok' : 'running',
    output_dir: title.outDir,
    source_static_dir: title.hfDir,
    plan: path.join(title.outDir, 'i2v_v1_plan.tsv'),
    prompts: path.join(title.outDir, 'i2v_v1_prompts.json'),
    provider: 'xai-oauth',
    auth: 'oauth',
    capability: 'i2v',
    task_count: title.tasks.length,
    completed: done,
    results: titleResults,
  }, null, 2)}\n`);
}

function taskReady(task, completed) {
  if (!task.dependsOn) return true;
  return completed.has(`${task.slug}/${task.dependsOn}`) && existsNonEmpty(task.inputImage);
}

async function main() {
  ensureDir(OUTPUT_ROOT);
  const titles = fs.readdirSync(SOURCE_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('memoryark-'))
    .map((entry) => path.join(SOURCE_ROOT, entry.name))
    .sort()
    .map(buildTitlePlan);

  const pending = titles.flatMap((title) => title.tasks);
  const running = new Set();
  const completed = new Set();
  const failed = [];
  const results = [];

  // Mark existing complete dependencies before scheduling.
  for (const task of pending) {
    if (existsNonEmpty(task.output)) {
      completed.add(`${task.slug}/${task.item}`);
    }
  }
  for (const title of titles) writeTitleSummary(title, results);
  writeBatchManifest(titles, results);

  await new Promise((resolve, reject) => {
    const schedule = () => {
      if (failed.length) {
        reject(failed[0]);
        return;
      }
      for (const task of pending) {
        const key = `${task.slug}/${task.item}`;
        if (running.size >= MAX_CONCURRENCY) break;
        if (completed.has(key) && results.some((result) => result.slug === task.slug && result.id === task.item)) continue;
        if (running.has(key)) continue;
        if (!taskReady(task, completed)) continue;
        running.add(key);
        runTask(task)
          .then((result) => {
            results.push(result);
            completed.add(key);
            const title = titles.find((candidate) => candidate.slug === task.slug);
            if (title) writeTitleSummary(title, results);
            writeBatchManifest(titles, results);
          })
          .catch((error) => {
            results.push({
              id: task.item,
              slug: task.slug,
              status: error.providerQuotaExhausted ? 'provider_quota_exhausted' : 'failed',
              error: error.message,
              output: task.output,
            });
            failed.push(error);
            writeBatchManifest(titles, results, error.providerQuotaExhausted ? 'provider_quota_exhausted' : 'failed');
          })
          .finally(() => {
            running.delete(key);
            schedule();
          });
      }
      const allDone = pending.every((task) => completed.has(`${task.slug}/${task.item}`));
      if (allDone && running.size === 0) resolve();
    };
    schedule();
  });

  for (const title of titles) writeTitleSummary(title, results);
  writeBatchManifest(titles, results, 'ok');
  console.log(`[complete] ${results.length} tasks processed across ${titles.length} titles`);
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
