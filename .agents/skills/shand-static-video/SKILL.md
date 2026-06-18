---
name: shand-static-video
description: Create publishable Shand still-image story videos with voice, BGM, subtitles, HyperFrames preview, still motion, FFmpeg review/final MP4s, and optional xAI OAuth image generation or vision audit.
---

# Shand Static Video

Use this skill for non-I2V still-image story videos. Load `shand-video-core`
first. Use `shand-xai-oauth-provider` for the default image, TTS, and vision
audit capability adapter unless the user explicitly selects another provider.

## Workflow

1. Prepare or generate stills with `run_scene_asset_packages.js`.
2. Audit stills for story fit, character consistency, background logic, and
   anatomy.
3. Build `narration.txt`, cue-driven `script.tsv`, `subtitles.ass`, and
   `motion_plan.tsv`.
4. Generate or reuse one story voice and one story-specific BGM track.
5. Build a HyperFrames still timeline with `build_still_timeline.js`.
6. Open HyperFrames Studio preview and fix content before final render.
7. Create review or production MP4 with `build_static_review_mp4.js`.
8. Validate with ffprobe and production notes.

Do not render the final MP4 before preview approval.

## Motion

Use continuous still motion per image group, not per subtitle cue. For final
static videos, prefer visible Ken Burns moves such as 20-25 percent zoom or pan
when the source image has enough safe margin.

Read [references/static-production.md](references/static-production.md) before
changing cover cards, MemoryArk behavior, transitions, or motion.

## Scripts

- `scripts/run_scene_asset_packages.js`: generate/audit still assets.
- `scripts/build_still_timeline.js`: build the HyperFrames Studio preview.
- `scripts/build_static_review_mp4.js`: create low-bitrate review or final
  static MP4s.
