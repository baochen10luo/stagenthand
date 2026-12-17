---
name: shand-i2v-video
description: Upgrade approved Shand still-image timelines into I2V video versions using provider capability adapters, HyperFrames video timelines, stripped native audio, bounded concurrency, and FFmpeg/ffprobe validation.
---

# Shand I2V Video

Use this skill only after stills, narration, subtitles, voice, BGM, and timing
are approved. For MemoryArk redraw stories, approve redraw stills first, then
generate and audit voice, then derive I2V durations from the approved voice
timing. Load `shand-video-core` first. Use `shand-xai-oauth-provider` as the
default I2V capability adapter unless the user explicitly selects another
provider. For Grok/xAI OAuth clip planning and generation, load the global
`grok-i2v` skill. This project skill owns story/redraw/voice/timeline policy;
`grok-i2v` owns provider clip generation, tail chaining, native-audio stripping,
and clip-level validation.

## Modes

Use `original` mode when the approved stills are already publishable and only
need motion. Keep the source story, stills, voice, subtitles, and timing locked.
Generate `i2v_plan.tsv` from the approved timeline, then run I2V.

Use `redraw` mode when the stills need visual repair before motion: character
consistency, style boards, safer composition, text removal, violence reduction,
or tone correction. In this mode, the approved redraw stills become the locked
I2V inputs. Do not pass original/story stills directly into I2V and call that
redraw; that is `original` mode. A hand-timed recipe plan is allowed when it
captures an approved edit better than the static timeline.

## Workflow

1. Choose `original` or `redraw` mode and record it in the run summary.
2. Keep approved stills and `script.tsv`; do not rewrite the story.
3. In `redraw` mode, create or reuse approved redraw stills before I2V.
   Store them in a clearly named directory such as
   `stills_redraw_v1_candidate/`; the I2V plan must reference those redraw
   stills, not the original story stills.
4. For multi-scene redraws, first create a style board and character reference
   sheets, then generate scene stills from those references. Run image audit
   and require pass before I2V.
5. For MemoryArk redraw, generate or reuse story voice, run the minimum
   language/voice/STT audit, then write `i2v_plan.tsv` from actual voice cue
   durations. Do not reuse fixed-duration review plans.
6. Write `i2v_plan.tsv` from the approved voice-timed timeline or approved
   recipe.
7. Generate prompts that preserve the first-frame composition.
8. Hand the approved plan and prompts to the global `grok-i2v` skill. For the
   current xAI OAuth account, use bounded concurrency 1 unless a live preflight
   proves a higher value safe.
9. Let `grok-i2v` split requests at the 15-second provider boundary and use the
   previous validated clip tail frame as the next clip first frame when needed.
10. Require `grok-i2v` to strip native audio; accept only outputs that fully
    decode and contain no audio stream.
11. Build a HyperFrames video timeline with `build_video_timeline.js`.
12. Review the I2V timeline, then render, mux voice/BGM/subtitles, and validate.
13. Before marking a MemoryArk final approved, check burned subtitle layout with
    the longest-cue contact sheet and run cue-by-cue STT pronunciation audit.
    Reburn subtitles for layout-only fixes; rerun TTS only for confirmed voice
    cue failures. If I2V timing is already approved, repair failed cues in their
    locked windows and validate those windows again from the final audio mix.
    Preserve explicit ASS `\\N` line breaks in the HyperFrames HTML timeline as
    real `<br>` elements; CSS wrapping alone can orphan a final CJK glyph even
    when the ASS layout itself is valid.

## Original Mode

```text
approved still timeline
  -> i2v_plan.tsv
  -> conservative first-frame prompts
  -> I2V clips
  -> stripped clips
  -> HyperFrames assembly
```

- Do not redraw or reinterpret the stills.
- Record `original` in the Shand run manifest, then execute provider clips with
  the global `grok-i2v` skill.
- Prefer generated plans from the static timeline.

## Redraw Mode

```text
story stills + audit notes
  -> people-free style board
  -> character reference sheets
  -> scene redraw stills from style + character refs
  -> image audit pass
  -> approved redraw stills (`stills_redraw_*`)
  -> recipe or timed i2v_plan.tsv
  -> conservative first-frame prompts
  -> I2V clips
  -> stripped clips
  -> HyperFrames assembly
```

- Treat redraw stills as the locked art direction once approved.
- If redraw stills do not exist yet, stop at redraw-still generation and review;
  do not continue into I2V.
- If redraw stills are approved but voice timing is not approved yet, stop at
  the voice/STT audit gate. I2V duration planning comes after voice timing.
- Keep the original storyboard background logic in redraw audit. Repeated
  backgrounds are allowed only when the original timeline repeats that location;
  environmental source images do not need forced characters.
- Do not generate each scene independently for character-driven stories. Use a
  manifest with `reference_tasks` for the style board and character sheets, then
  scene tasks that reference those assets. This matches the Bloodline Jianghu v8
  flow and prevents per-scene style or identity drift.
- Audit must check rendering style, not only character identity. Choose the
  visual language that fits the story, then keep that language consistent across
  the batch; a scene fails if it drifts into a different visual language from
  the approved style board.
- For life-story timelines, do not force one character sheet across all ages or
  life phases. Use a small number of stage references, such as childhood,
  searching adult, married/home, and serving/late-life. Clothing, age, posture,
  and emotional bearing may change by stage; face, build, and core presence
  should still read as the same person.
- Apply stage references to recurring supporting characters too. A spouse,
  parent, child, or pastor may need home, grief, ministry, or late-life stage
  references when clothing and role visibly change across the story.
- Image dimensions are not enough. Even with `--aspect-ratio 9:16`, reject
  outputs that draw letterbox bars, black bands, blank lower panels, or contact
  sheet layouts inside the 9:16 canvas. Regenerate with full-bleed, edge-to-edge
  composition instructions before I2V.
- Record `redraw` in the Shand run manifest, then execute provider clips with
  the global `grok-i2v` skill.
- A recipe plan can reuse known-good clips and hand-tuned timing.

For example, `memory-ark-bloodline-jianghu-static-v1` v8 is a redraw-mode
recipe: `references/redraw_v4_style_board.png`,
`references/redraw_v4_*_character.png`, `stills_redraw_v4_candidate/`,
`audit_redraw_v4_candidate_batch*.json`,
`i2v_redraw_v8_timed_plan.tsv`, and `i2v_redraw_v8_timed_prompts.json`.

## Rules

- Treat approved stills or approved redraw stills as locked art direction.
- Do not ask I2V to redesign characters, camera angle, clothing, or setting.
- I2V prompts preserve the approved first frame; they do not fix redraw-stage
  style or character problems.
- Keep motion natural and local to the approved shot.
- Do not insert transition animation between split parts of the same narration
  beat.
- Resume with `--skip-existing` when rerunning partial plans.

Read [references/i2v-plan.md](references/i2v-plan.md) before changing split
rules, tail-frame chaining, or concurrency.

## Scripts

- Global `~/.codex/skills/grok-i2v/scripts/run_i2v_plan.js`: canonical Grok/xAI
  OAuth I2V plan runner for new work.
- `scripts/run_i2v_plan.js`: compatibility runner for existing Shand manifests;
  do not add new provider workflow rules here.
- `scripts/build_video_timeline.js`: assemble stripped clips into HyperFrames.
