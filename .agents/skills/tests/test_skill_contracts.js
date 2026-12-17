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
      "build_ass_from_script_tsv.js",
      "run_scene_asset_packages.js",
      "motion_plan.tsv",
      "HyperFrames Studio preview",
      "MemoryArk static v4/v5",
      "Do not render the final MP4 before preview approval",
    ],
    scripts: [
      "build_static_review_mp4.js",
      "build_ass_from_script_tsv.js",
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

const coreAudioReference = fs.readFileSync(path.join(skillsDir, "shand-video-core", "references", "audio.md"), "utf8");
assert.ok(coreAudioReference.includes("0.25-0.32"), "audio reference should define a practical BGM volume range");
assert.ok(coreAudioReference.includes("Values around\n0.15 are usually too quiet"), "audio reference should warn about too-quiet BGM");
assert.ok(coreAudioReference.includes("loop the music"), "audio reference should require looping BGM when the track is shorter than the render");
assert.ok(coreAudioReference.includes("insert matching\nsilence into the narration track"), "audio reference should prevent cue pause drift");

const coreSubtitleReference = fs.readFileSync(path.join(skillsDir, "shand-video-core", "references", "subtitles.md"), "utf8");
assert.ok(coreSubtitleReference.includes("Do not add per-cue pause"), "subtitle reference should prevent cue pause drift");

const coreValidationReference = fs.readFileSync(path.join(skillsDir, "shand-video-core", "references", "validation.md"), "utf8");
assert.ok(coreValidationReference.includes("0.25 seconds"), "validation reference should cap timeline/final duration drift");
assert.ok(coreValidationReference.includes("subtitle audit status is pass"), "validation reference should require subtitle audit pass");
assert.ok(coreValidationReference.includes("stable review") && coreValidationReference.includes("gallery entry"), "validation reference should require stable batch review galleries");

const staticProductionReference = fs.readFileSync(path.join(skillsDir, "shand-static-video", "references", "static-production.md"), "utf8");
assert.ok(staticProductionReference.includes("opening story home/cover image"), "static production reference should require ending cover card");
assert.ok(staticProductionReference.includes("Keep voice stopped during this card"), "static production reference should keep voice out of ending cover card");
assert.ok(staticProductionReference.includes("--end-card-title"), "static production reference should require titled ending cover cards for v5");
assert.ok(staticProductionReference.includes("single review folder"), "static production reference should require a consolidated review folder");
assert.ok(staticProductionReference.includes("150-180 seconds"), "static production reference should define the MemoryArk duration target");
assert.ok(staticProductionReference.includes("no opening title card"), "static production reference should define the accepted MemoryArk v5 final shape");
assert.ok(staticProductionReference.includes("overwrite the same meaningful v5 final filenames"), "static production reference should keep review filenames stable");

const stillTimelineScript = fs.readFileSync(path.join(skillsDir, "shand-static-video", "scripts", "build_still_timeline.js"), "utf8");
assert.ok(stillTimelineScript.includes("--end-card-title"), "still timeline builder should support titled end cards");
assert.ok(stillTimelineScript.includes("end-card-title"), "still timeline builder should render an end-card title overlay");

console.log("skill contracts ok");
