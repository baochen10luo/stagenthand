#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

function usage() {
  console.error("usage: run_i2v_plan.js --plan <file.tsv> --prompts <file.json> [--workflow-mode original|redraw] [--output-dir <dir>] [--shand ./shand] [--concurrency N] [--skip-existing] [--dry-run]");
  process.exit(64);
}

const args = process.argv.slice(2);
const forwarded = [];
let workflowMode = "original";
let planPath = "";
let outputDir = "";

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--workflow-mode") {
    workflowMode = args[++i] || "";
  } else if (arg === "--shand") {
    forwarded.push("--runner", args[++i] || "");
  } else {
    forwarded.push(arg);
    if (arg === "--plan") planPath = args[i + 1] || "";
    if (arg === "--output-dir") outputDir = args[i + 1] || "";
  }
}

if (!["original", "redraw"].includes(workflowMode) || !planPath) usage();

const globalRunner = path.join(os.homedir(), ".codex", "skills", "grok-i2v", "scripts", "run_i2v_plan.js");
if (!fs.existsSync(globalRunner)) {
  console.error(`global grok-i2v runner not found: ${globalRunner}`);
  process.exit(1);
}

const baseDir = outputDir ? path.resolve(outputDir) : path.dirname(path.resolve(planPath));
const child = spawn(process.execPath, [globalRunner, ...forwarded], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(error.message || String(error));
  process.exit(1);
});

child.on("close", (code) => {
  const globalSummary = path.join(baseDir, "grok_i2v_run_summary.json");
  const compatibilitySummary = path.join(baseDir, `i2v_${workflowMode}_run_summary.json`);
  if (fs.existsSync(globalSummary)) {
    try {
      const summary = JSON.parse(fs.readFileSync(globalSummary, "utf8"));
      summary.workflow_mode = workflowMode;
      summary.canonical_summary = globalSummary;
      fs.writeFileSync(compatibilitySummary, `${JSON.stringify(summary, null, 2)}\n`);
    } catch (error) {
      console.error(`write compatibility summary: ${error.message || String(error)}`);
      process.exit(1);
    }
  }
  process.exit(code === null ? 1 : code);
});
