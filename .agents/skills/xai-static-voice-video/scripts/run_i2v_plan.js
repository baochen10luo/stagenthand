#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

function usage() {
  console.error("usage: run_i2v_plan.js --plan <file.tsv> --prompts <file.json> [--output-dir <dir>] [--shand ./shand] [--concurrency N] [--skip-existing] [--dry-run]");
  process.exit(64);
}

const args = process.argv.slice(2);
let planPath = "";
let promptsPath = "";
let outputDir = "";
let shand = "./shand";
let concurrency = 2;
let skipExisting = false;
let dryRun = false;

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--plan") planPath = args[++i] || "";
  else if (arg === "--prompts") promptsPath = args[++i] || "";
  else if (arg === "--output-dir") outputDir = args[++i] || "";
  else if (arg === "--shand") shand = args[++i] || "";
  else if (arg === "--concurrency") concurrency = Number(args[++i]);
  else if (arg === "--skip-existing") skipExisting = true;
  else if (arg === "--dry-run") dryRun = true;
  else if (arg === "--help" || arg === "-h") usage();
  else usage();
}

if (!planPath || !promptsPath || !Number.isInteger(concurrency) || concurrency < 1) usage();

const planAbs = path.resolve(planPath);
const planDir = path.dirname(planAbs);
const baseDir = outputDir ? path.resolve(outputDir) : planDir;
const prompts = JSON.parse(fs.readFileSync(promptsPath, "utf8"));
const logsDir = path.join(baseDir, "i2v_redraw_v8_logs");
fs.mkdirSync(logsDir, { recursive: true });

function resolvePath(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return path.isAbsolute(raw) ? raw : path.resolve(baseDir, raw);
}

function relPath(value) {
  return path.relative(process.cwd(), value).split(path.sep).join("/");
}

function readTSV(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const header = lines.shift().split("\t");
  return lines.map((line) => {
    const parts = line.split("\t");
    const row = {};
    header.forEach((key, i) => {
      row[key] = parts[i] || "";
    });
    return row;
  });
}

const rows = readTSV(planAbs).map((row) => {
  const id = String(row.item || "").trim();
  const task = {
    id,
    timelineDuration: Number(row.timeline_duration),
    generationDuration: Number(row.generation_duration),
    inputImage: resolvePath(row.input_image),
    output: resolvePath(row.output),
    mode: String(row.mode || "direct").trim(),
    note: row.note || "",
    status: "pending",
  };
  if (!id || !Number.isFinite(task.timelineDuration) || !Number.isFinite(task.generationDuration) || !task.inputImage || !task.output) {
    throw new Error(`invalid plan row: ${JSON.stringify(row)}`);
  }
  return task;
});

const tasksById = new Map(rows.map((task) => [task.id, task]));

function neededTailInputs() {
  const needs = [];
  for (const task of rows) {
    if (fs.existsSync(task.inputImage)) continue;
    const base = path.basename(task.inputImage, path.extname(task.inputImage));
    if (!base.endsWith("_tail")) continue;
    const producerId = base.slice(0, -"_tail".length);
    const producer = tasksById.get(producerId);
    if (producer) needs.push({ producer, tailPath: task.inputImage });
  }
  return needs;
}

function runProcess(label, cmd, cmdArgs, logBase, options = {}) {
  return new Promise((resolve) => {
    const stdoutPath = `${logBase}.stdout.json`;
    const stderrPath = `${logBase}.stderr.log`;
    const stdout = fs.createWriteStream(stdoutPath);
    const stderr = fs.createWriteStream(stderrPath);
    const startedAt = new Date().toISOString();
    const child = spawn(cmd, cmdArgs, {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    child.stdout.pipe(stdout);
    child.stderr.pipe(stderr);
    child.on("error", (err) => {
      stdout.end();
      stderr.end();
      resolve({ label, status: "error", error: err.message, stdout: stdoutPath, stderr: stderrPath, started_at: startedAt, ended_at: new Date().toISOString() });
    });
    child.on("close", (code) => {
      stdout.end();
      stderr.end();
      const result = { label, status: code === 0 ? "ok" : "error", exit_code: code, stdout: stdoutPath, stderr: stderrPath, started_at: startedAt, ended_at: new Date().toISOString() };
      if (code !== 0) {
        result.error = fs.existsSync(stderrPath) ? fs.readFileSync(stderrPath, "utf8").trim().slice(0, 3000) : `exit ${code}`;
      }
      resolve(result);
    });
  });
}

async function extractTail(task, tailPath) {
  if (dryRun || fs.existsSync(tailPath)) return { status: "skipped", tail: relPath(tailPath) };
  if (!fs.existsSync(task.output)) return { status: "missing_source", tail: relPath(tailPath), source: relPath(task.output) };
  fs.mkdirSync(path.dirname(tailPath), { recursive: true });
  const at = Math.max(0, Math.min(task.timelineDuration, task.generationDuration) - 0.05);
  const logBase = path.join(logsDir, `${task.id}_tail`);
  const result = await runProcess(
    `${task.id}_tail`,
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", "-ss", at.toFixed(2), "-i", task.output, "-frames:v", "1", tailPath],
    logBase,
  );
  return { ...result, tail: relPath(tailPath), source: relPath(task.output), at };
}

async function ensureTailInputs() {
  const extracted = [];
  for (const need of neededTailInputs()) {
    if ((need.producer.status === "done" || need.producer.status === "skipped") && fs.existsSync(need.producer.output)) {
      extracted.push(await extractTail(need.producer, need.tailPath));
    }
  }
  return extracted;
}

function readyTasks() {
  return rows.filter((task) => {
    if (task.status !== "pending") return false;
    if (task.mode === "reuse") return fs.existsSync(task.output);
    if (!fs.existsSync(task.inputImage)) {
      if (!dryRun) return false;
      const base = path.basename(task.inputImage, path.extname(task.inputImage));
      if (!base.endsWith("_tail")) return false;
      const producerId = base.slice(0, -"_tail".length);
      const producer = tasksById.get(producerId);
      if (!producer || (producer.status !== "done" && producer.status !== "skipped")) return false;
    }
    if (skipExisting && fs.existsSync(task.output) && fs.statSync(task.output).size > 0) return true;
    return true;
  });
}

async function runTask(task) {
  fs.mkdirSync(path.dirname(task.output), { recursive: true });
  if (task.mode === "reuse") {
    if (!fs.existsSync(task.output)) return { id: task.id, status: "error", error: "reuse output missing", output: relPath(task.output) };
    return { id: task.id, status: "skipped", mode: task.mode, output: relPath(task.output) };
  }
  if (skipExisting && fs.existsSync(task.output) && fs.statSync(task.output).size > 0) {
    return { id: task.id, status: "skipped", mode: task.mode, output: relPath(task.output) };
  }
  const prompt = String(prompts[task.id] || "").trim();
  if (!prompt) return { id: task.id, status: "error", error: "missing prompt", output: relPath(task.output) };
  const cmdArgs = [
    "xai",
    "video",
    "i2v",
    "--image",
    relPath(task.inputImage),
    "--prompt",
    prompt,
    "--duration",
    String(task.generationDuration),
    "--aspect-ratio",
    "9:16",
    "--resolution",
    "720p",
    "--output",
    relPath(task.output),
  ];
  if (dryRun) {
    return { id: task.id, status: "planned", mode: task.mode, command: [shand, ...cmdArgs], output: relPath(task.output) };
  }
  const logBase = path.join(logsDir, task.id.replace(/[^a-zA-Z0-9_.-]/g, "_"));
  const result = await runProcess(task.id, shand, cmdArgs, logBase);
  return { id: task.id, mode: task.mode, command: [shand, ...cmdArgs], input_image: relPath(task.inputImage), output: relPath(task.output), ...result };
}

async function main() {
  const results = [];
  const tailResults = [];
  let active = 0;
  let failed = false;

  await ensureTailInputs();

  await new Promise((resolve) => {
    function pump() {
      if (failed) {
        if (active === 0) resolve();
        return;
      }
      for (;;) {
        const ready = readyTasks().find((task) => task.status === "pending");
        if (!ready || active >= concurrency) break;
        ready.status = "running";
        active += 1;
        runTask(ready).then(async (result) => {
          ready.status = result.status === "error" ? "error" : (result.status === "skipped" ? "skipped" : "done");
          results.push(result);
          console.error(`${result.status}: ${ready.id}`);
          if (result.status === "error") failed = true;
          tailResults.push(...await ensureTailInputs());
        }).catch((err) => {
          ready.status = "error";
          results.push({ id: ready.id, status: "error", error: err.message || String(err) });
          failed = true;
        }).finally(() => {
          active -= 1;
          pump();
        });
      }
      const remaining = rows.filter((task) => task.status === "pending" || task.status === "running");
      if (active === 0 && remaining.length === 0) resolve();
      if (active === 0 && remaining.length > 0 && readyTasks().length === 0) {
        for (const task of remaining) {
          task.status = "blocked";
          results.push({ id: task.id, status: "error", error: `blocked waiting for input ${relPath(task.inputImage)}`, output: relPath(task.output) });
        }
        failed = true;
        resolve();
      }
    }
    pump();
  });

  const summary = {
    status: failed ? "error" : "ok",
    output_dir: relPath(baseDir),
    plan: relPath(planAbs),
    prompts: relPath(path.resolve(promptsPath)),
    concurrency,
    generated_at: new Date().toISOString(),
    results,
    tail_results: tailResults,
  };
  const summaryPath = path.join(baseDir, "i2v_redraw_v8_timed_run_summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
