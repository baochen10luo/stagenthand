#!/usr/bin/env node
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const repo = path.resolve(__dirname, "../../..");
const skillsDir = path.join(repo, ".agents", "skills");

const expectedSkills = {
  "shand-pipeline": {
    maxLines: 120,
    required: [
      "default_provider: xai-oauth",
      "provider resolver",
      "capability adapter",
      "fail early",
      "Do not silently fall back to local models",
      "shand-xai-oauth-provider",
      "shand-static-video",
      "shand-i2v-video",
      "shand-video-core",
    ],
  },
  "shand-video-core": {
    maxLines: 180,
    required: [
      "narration.txt",
      "script.tsv",
      "subtitles.ass",
      "HyperFrames",
      "FFmpeg",
      "ffprobe",
      "voice and subtitles",
      "references/subtitles.md",
      "references/audio.md",
      "references/validation.md",
    ],
  },
  "shand-static-video": {
    maxLines: 180,
    required: [
      "shand-video-core",
      "shand-xai-oauth-provider",
      "build_still_timeline.js",
      "build_static_review_mp4.js",
      "run_scene_asset_packages.js",
      "motion_plan.tsv",
      "HyperFrames Studio preview",
      "Do not render the final MP4 before preview approval",
    ],
    scripts: [
      "build_static_review_mp4.js",
      "build_still_timeline.js",
      "run_scene_asset_packages.js",
    ],
  },
  "shand-i2v-video": {
    maxLines: 180,
    required: [
      "shand-video-core",
      "shand-xai-oauth-provider",
      "approved stills",
      "run_i2v_plan.js",
      "build_video_timeline.js",
      "strip native audio",
      "tail frame",
      "bounded concurrency",
    ],
    scripts: [
      "run_i2v_plan.js",
      "build_video_timeline.js",
    ],
  },
  "shand-xai-oauth-provider": {
    maxLines: 160,
    required: [
      "capability adapter",
      "xAI OAuth",
      "Grok",
      "image generation",
      "vision audit",
      "I2V",
      "TTS",
      "Do not call local models",
      "request_id",
    ],
  },
};

function readSkill(name) {
  const file = path.join(skillsDir, name, "SKILL.md");
  assert.ok(fs.existsSync(file), `${name} SKILL.md should exist`);
  return fs.readFileSync(file, "utf8");
}

function parseFrontmatter(name, body) {
  const match = body.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(match, `${name} should have YAML frontmatter`);
  const keys = match[1]
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Za-z0-9_-]+):/))
    .filter(Boolean)
    .map((matchLine) => matchLine[1]);
  assert.deepStrictEqual(keys.sort(), ["description", "name"], `${name} frontmatter should only contain name and description`);
  assert.ok(match[1].includes(`name: ${name}`), `${name} frontmatter name should match folder`);
  assert.ok(!match[1].includes("[TODO"), `${name} frontmatter should not contain TODO text`);
}

function assertReferencedFilesExist(name, body) {
  const skillDir = path.join(skillsDir, name);
  const refs = [...body.matchAll(/\((references\/[^)\s]+\.md)\)/g)].map((match) => match[1]);
  for (const ref of refs) {
    assert.ok(fs.existsSync(path.join(skillDir, ref)), `${name} references missing file: ${ref}`);
  }
}

function assertNodeScriptChecks(name, scripts) {
  for (const script of scripts || []) {
    const file = path.join(skillsDir, name, "scripts", script);
    assert.ok(fs.existsSync(file), `${name} missing script: ${script}`);
    const result = spawnSync("node", ["--check", file], { encoding: "utf8" });
    assert.strictEqual(result.status, 0, `${name}/${script} should pass node --check\n${result.stderr}`);
  }
}

for (const [name, contract] of Object.entries(expectedSkills)) {
  const body = readSkill(name);
  parseFrontmatter(name, body);
  assert.ok(!body.includes("[TODO"), `${name} should not contain template TODO text`);
  assert.ok(body.split(/\r?\n/).length <= contract.maxLines, `${name} should stay concise and use references`);
  for (const phrase of contract.required) {
    assert.ok(body.includes(phrase), `${name} should include contract phrase: ${phrase}`);
  }
  assertReferencedFilesExist(name, body);
  assertNodeScriptChecks(name, contract.scripts);
}

const legacyXaiSkill = readSkill("xai-static-voice-video");
assert.ok(
  legacyXaiSkill.includes("Compatibility wrapper") && legacyXaiSkill.includes("shand-static-video"),
  "xai-static-voice-video should be a compatibility wrapper pointing to shand-static-video",
);
assert.ok(
  legacyXaiSkill.split(/\r?\n/).length <= 80,
  "xai-static-voice-video compatibility wrapper should be short",
);

const legacyPipelineSkill = readSkill("aiark-pipeline");
parseFrontmatter("aiark-pipeline", legacyPipelineSkill);
assert.ok(
  legacyPipelineSkill.includes("Compatibility wrapper") && legacyPipelineSkill.includes("shand-pipeline"),
  "aiark-pipeline should be a compatibility wrapper pointing to shand-pipeline",
);
assert.ok(
  legacyPipelineSkill.split(/\r?\n/).length <= 80,
  "aiark-pipeline compatibility wrapper should be short",
);

console.log("skill contracts ok");
