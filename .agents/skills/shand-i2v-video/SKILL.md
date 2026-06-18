---
name: shand-i2v-video
description: Upgrade approved Shand still-image timelines into I2V video versions using provider capability adapters, HyperFrames video timelines, stripped native audio, bounded concurrency, and FFmpeg/ffprobe validation.
---

# Shand I2V Video

Use this skill only after stills, narration, subtitles, voice, BGM, and timing
are approved. Load `shand-video-core` first. Use `shand-xai-oauth-provider` as
the default I2V capability adapter unless the user explicitly selects another
provider.

## Workflow

1. Keep approved stills and `script.tsv`; do not rewrite the story.
2. Write `i2v_plan.tsv` from the approved timeline.
3. Generate prompts that preserve the first-frame composition.
4. Run `run_i2v_plan.js` with bounded concurrency, default 2.
5. For segments longer than one provider clip, use the previous clip tail frame
   as the next clip first frame.
6. strip native audio from every generated clip before timeline assembly.
7. Build a HyperFrames video timeline with `build_video_timeline.js`.
8. Review the I2V timeline, then render, mux voice/BGM/subtitles, and validate.

## Rules

- Treat approved stills as locked art direction.
- Do not ask I2V to redesign characters, camera angle, clothing, or setting.
- Keep motion natural and local to the approved shot.
- Do not insert transition animation between split parts of the same narration
  beat.
- Resume with `--skip-existing` when rerunning partial plans.

Read [references/i2v-plan.md](references/i2v-plan.md) before changing split
rules, tail-frame chaining, or concurrency.

## Scripts

- `scripts/run_i2v_plan.js`: execute or dry-run I2V tasks.
- `scripts/build_video_timeline.js`: assemble stripped clips into HyperFrames.
