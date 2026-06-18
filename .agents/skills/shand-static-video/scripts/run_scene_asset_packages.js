#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

function usage() {
  console.error("usage: run_scene_asset_packages.js --manifest <file> [--shand <path>] [--concurrency N] [--only id,id] [--skip-existing] [--no-audit] [--dry-run]");
  process.exit(64);
}

const args = process.argv.slice(2);
let manifestPath = "";
let shand = "./shand";
let concurrencyOverride = 0;
let only = null;
let skipExisting = false;
let noAudit = false;
let dryRun = false;

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--manifest") {
    manifestPath = args[++i] || "";
  } else if (arg === "--shand") {
    shand = args[++i] || "";
  } else if (arg === "--concurrency") {
    concurrencyOverride = Number(args[++i]);
  } else if (arg === "--only") {
    only = new Set(String(args[++i] || "").split(",").map((v) => v.trim()).filter(Boolean));
  } else if (arg === "--skip-existing") {
    skipExisting = true;
  } else if (arg === "--no-audit") {
    noAudit = true;
  } else if (arg === "--dry-run") {
    dryRun = true;
  } else if (arg === "--help" || arg === "-h") {
    usage();
  } else {
    usage();
  }
}

if (!manifestPath) usage();

const manifestDir = path.dirname(path.resolve(manifestPath));
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const outputDir = manifest.output_dir ? path.resolve(String(manifest.output_dir)) : manifestDir;
const logsDir = path.join(outputDir, manifest.logs_dir || "scene_asset_logs");
fs.mkdirSync(outputDir, { recursive: true });
fs.mkdirSync(logsDir, { recursive: true });

function resolvePath(value, baseDir = outputDir) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//.test(raw) || raw.startsWith("data:image/")) return raw;
  return path.isAbsolute(raw) ? raw : path.resolve(baseDir, raw);
}

function relPath(value) {
  if (!value) return "";
  if (/^https?:\/\//.test(value) || value.startsWith("data:image/")) return value;
  return path.relative(process.cwd(), value).split(path.sep).join("/");
}

function taskOutput(task) {
  return resolvePath(task.output, outputDir);
}

function taskRefs(task) {
  const refs = [
    ...(manifest.global_references || []),
    ...(manifest.global_style_references || []),
    ...(manifest.global_character_references || []),
    ...(task.style_references || []),
    ...(task.character_references || []),
    ...(task.references || []),
  ].map((ref) => resolvePath(ref, outputDir)).filter(Boolean);
  if (refs.length > 3) {
    throw new Error(`task ${task.id || task.output} has ${refs.length} references; xAI image edit supports at most 3`);
  }
  return refs;
}

function buildImageCommand(task) {
  const refs = taskRefs(task);
  const output = taskOutput(task);
  const cmdArgs = ["xai", "image", refs.length > 0 ? "edit" : "generate"];
  cmdArgs.push("--prompt", String(task.prompt || "").trim());
  cmdArgs.push("--output", relPath(output));
  cmdArgs.push("--model", task.model || manifest.model || "grok-imagine-image-quality");
  cmdArgs.push("--aspect-ratio", task.aspect_ratio || manifest.aspect_ratio || "9:16");
  cmdArgs.push("--resolution", task.resolution || manifest.resolution || "1k");
  for (const ref of refs) cmdArgs.push("--reference", relPath(ref));
  if (dryRun) cmdArgs.push("--dry-run");
  return { cmdArgs, output, refs };
}

function runProcess(label, cmd, cmdArgs, logBase) {
  return new Promise((resolve) => {
    const stdoutPath = `${logBase}.stdout.json`;
    const stderrPath = `${logBase}.stderr.log`;
    const stdout = fs.createWriteStream(stdoutPath);
    const stderr = fs.createWriteStream(stderrPath);
    const startedAt = new Date().toISOString();
    const child = spawn(cmd, cmdArgs, { cwd: process.cwd(), env: process.env });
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
        result.error = fs.existsSync(stderrPath) ? fs.readFileSync(stderrPath, "utf8").trim().slice(0, 2000) : `exit ${code}`;
      }
      resolve(result);
    });
  });
}

async function runTask(task) {
  const id = String(task.id || path.basename(task.output || "scene")).trim();
  const output = taskOutput(task);
  if (!task.prompt || !String(task.prompt).trim()) {
    return { id, output: relPath(output), status: "error", error: "missing prompt" };
  }
  if (skipExisting && output && fs.existsSync(output) && fs.statSync(output).size > 0) {
    return { id, output: relPath(output), status: "skipped" };
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const { cmdArgs, refs } = buildImageCommand(task);
  if (dryRun) {
    return {
      id,
      output: relPath(output),
      references: refs.map(relPath),
      command: [shand, ...cmdArgs],
      status: "planned",
    };
  }
  const logBase = path.join(logsDir, `${id.replace(/[^a-zA-Z0-9_.-]/g, "_")}`);
  const result = await runProcess(id, shand, cmdArgs, logBase);
  return {
    id,
    output: relPath(output),
    references: refs.map(relPath),
    command: [shand, ...cmdArgs],
    ...result,
  };
}

async function runPool(tasks, concurrency) {
  const results = new Array(tasks.length);
  let index = 0;
  async function worker() {
    for (;;) {
      const current = index;
      index += 1;
      if (current >= tasks.length) return;
      results[current] = await runTask(tasks[current]);
      console.error(`${results[current].status}: ${results[current].id}`);
    }
  }
  const workers = [];
  for (let i = 0; i < Math.max(1, concurrency); i += 1) workers.push(worker());
  await Promise.all(workers);
  return results;
}

async function runAudit(sceneResults) {
  if (noAudit || dryRun || !manifest.audit || manifest.audit.enabled === false) return [];
  const story = String(manifest.audit.story || manifest.story || "").trim();
  if (!story) return [{ status: "skipped", error: "audit story is empty" }];
  const okScenes = sceneResults
    .filter((r) => r && (r.status === "ok" || r.status === "skipped") && r.output && fs.existsSync(resolvePath(r.output, process.cwd())))
    .map((r) => resolvePath(r.output, process.cwd()));
  const batchSize = Math.max(1, Number(manifest.audit.batch_size || 4));
  const auditResults = [];
  for (let i = 0; i < okScenes.length; i += batchSize) {
    const batch = okScenes.slice(i, i + batchSize);
    const batchNo = String(auditResults.length + 1).padStart(3, "0");
    const output = resolvePath((manifest.audit.output_prefix || "audit_scene_assets_batch") + batchNo + ".json", outputDir);
    const cmdArgs = ["xai", "image", "audit-story", "--story", story, "--output", relPath(output)];
    if (manifest.audit.model) cmdArgs.push("--model", manifest.audit.model);
    for (const scene of batch) cmdArgs.push("--scene", relPath(scene));
    const logBase = path.join(logsDir, `audit_${batchNo}`);
    const result = await runProcess(`audit_${batchNo}`, shand, cmdArgs, logBase);
    auditResults.push({ batch: Number(batchNo), scenes: batch.map(relPath), output: relPath(output), command: [shand, ...cmdArgs], ...result });
    console.error(`${result.status}: audit_${batchNo}`);
  }
  return auditResults;
}

(async () => {
  const referenceTasks = (manifest.reference_tasks || []).filter((task) => !only || only.has(task.id));
  const sceneTasks = (manifest.scene_tasks || manifest.tasks || []).filter((task) => !only || only.has(task.id));
  const concurrency = concurrencyOverride > 0 ? concurrencyOverride : Number(manifest.concurrency || 2);

  const referenceResults = [];
  for (const task of referenceTasks) {
    const result = await runTask(task);
    referenceResults.push(result);
    console.error(`${result.status}: ${result.id}`);
    if (result.status === "error" && task.required !== false) {
      const summary = { status: "error", output_dir: relPath(outputDir), reference_results: referenceResults, scene_results: [], audit_results: [] };
      fs.writeFileSync(path.join(outputDir, manifest.summary || "scene_asset_run_summary.json"), JSON.stringify(summary, null, 2));
      process.exit(1);
    }
  }

  const sceneResults = await runPool(sceneTasks, concurrency);
  const auditResults = await runAudit(sceneResults);
  const failed = [...referenceResults, ...sceneResults, ...auditResults].filter((r) => r.status === "error");
  const summary = {
    status: failed.length ? "error" : "ok",
    output_dir: relPath(outputDir),
    concurrency,
    generated_at: new Date().toISOString(),
    reference_results: referenceResults,
    scene_results: sceneResults,
    audit_results: auditResults,
  };
  fs.writeFileSync(path.join(outputDir, manifest.summary || "scene_asset_run_summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  console.error(err && err.stack ? err.stack : String(err));
  process.exit(1);
});
