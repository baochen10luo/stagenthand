---
name: xai-static-voice-video
description: Create voiced non-I2V static story videos in StagentHand with Grok xAI OAuth image generation/editing, character reference sheets for consistency, xAI OAuth TTS, HyperFrames still-image timelines, FFmpeg final muxing, preview extraction, and ffprobe validation. Use when the user wants a static-image video with voice, no SVG-drawn art, no Remotion, no local TTS/model, no I2V unless explicitly requested, and xAI OAuth as the only AI provider.
---

# xAI Static Voice Video

Use this skill first for the non-I2V static pipeline: Grok-generated stills,
HyperFrames still-image timeline, xAI OAuth voice, and FFmpeg final muxing.
I2V is an explicit upgrade path only; do not use it unless the user asks for
I2V, animation, moving clips, or a video-generation upgrade.

## Default Non-I2V Pipeline

This is the default route for voiced story tests:

```text
story
  -> xAI OAuth shot plan
  -> Grok character sheets
  -> Grok referenced stills
  -> narration.txt
  -> script.tsv timing map
  -> subtitles.ass derived from narration.txt
  -> xAI OAuth voice
  -> optional BGM
  -> xAI OAuth vision audit
  -> HyperFrames still-image timeline project
  -> HyperFrames Studio HITL preview
  -> HyperFrames still-image timeline render
  -> FFmpeg mux/finalize
  -> ffprobe + preview extraction
```

Hard rules:

- Do not run `shand xai video i2v`.
- Do not generate MP4 clips per scene.
- Do not use Remotion, browser automation, local image models, or local TTS.
- Use `timeline_hyperframes.mp4` from still images as the video source.
- Final filename should identify this as non-I2V by omitting `i2v`, for example
  `<story-slug>-grok-ref-xai-voice-v1.mp4`.

## Contract

- Generate visual assets with Grok xAI image endpoints. Do not hand-draw SVG
  story cards for production rough cuts.
- Generate character sheets before scene stills. Treat character sheets as the
  source of truth for character appearance.
- Generate scene stills from prompts plus character/style reference images.
- For the default static pipeline, use a newly rendered HyperFrames still-image
  timeline as the video source.
- For I2V upgrades, use the audited still as the first frame/source image for
  `shand xai video i2v`; do not ask I2V to redesign the scene.
- Generate narration/dialogue audio with `shand xai voice probe`.
- Do not use Remotion, local TTS, Polly, Qwen, or browser automation.
- Treat `narration.txt` as the only source of truth for voice and subtitles.
  `subtitles.ass` must be generated from the narration text by splitting and
  timing those same words. Do not write separate summary subtitles.
- Story titles, article titles, source labels, chapter names, and theme
  headings are metadata, not narration. Strip them before cue splitting and
  record removals in `narration_clean_audit.json`.
- Add visible subtitles with an ASS subtitle file when the rough cut has voice.
- Run an xAI OAuth vision audit on generated stills before final packaging.
- Audit animal anatomy explicitly. Regenerate any still or I2V clip with extra
  arms, six hands, duplicated forelegs, fused limbs, malformed hooves, or other
  impossible limb counts.
- Use FFmpeg for muxing/final packaging and `ffprobe` for validation.
- For I2V upgrades, strip native audio from every xAI-generated clip before it
  enters HyperFrames, FFmpeg concat, or review exports. xAI video outputs may
  contain generated AAC sound effects, and current public xAI video generation
  docs do not expose a reliable mute/silent parameter. The reviewed voice/BGM
  mix is the only intended audio bed.
- Keep outputs under `outputs/<slug>/`.
- Use meaningful final filenames, for example
  `<story-slug>-grok-ref-xai-voice-v1.mp4`.
- Use fixed output naming by artifact type:
  - static review MP4: `review/<story-slug>-static-review-low-540p.mp4`
  - static production MP4: `final/<story-slug>-static-xai-voice-v1.mp4`
  - I2V review MP4: `review/<story-slug>-i2v-review-low-540p.mp4`
  - I2V production MP4: `final/<story-slug>-i2v-xai-voice-v1.mp4`
  - xAI-native production MP4: `final/<story-slug>-xai-native-v1.mp4`
- Treat static production MP4s as publishable videos, not as rough review
  exports. Static production must include cue-driven subtitles, xAI voice, BGM,
  a short cover/title opening, a short end card, final hold/fade-out, ffprobe
  metadata, contact sheet, and production notes when music is used.
- For batch production, do not reuse a single fixed voice and a single fixed
  music track for every story. Choose one xAI OAuth voice per story from the
  approved voice candidates, keep that voice consistent within the story, and
  choose BGM per story based on tone and content.
- Treat random voice selection as sticky per story. On the first production
  pass, choose one approved voice and write `voice_selection.json`; later BGM,
  subtitle, or render-only revisions should reuse that voice unless the user
  explicitly passes a new `--voice` or edits the story voice setting.
- Do not add MemoryArk, Menu React, framework, tool, or brand labels to the
  opening/title card unless the user explicitly asks for branding. The opening
  should use a story image, usually the first approved still, with plain title
  text over it.
- Static production should use restrained transition language: no transition
  between consecutive subtitle cues that use the same still; short fades of
  about 0.2-0.35 seconds when the underlying still changes; longer fades only
  for title, ending, or major time/location jumps.
- Static production should add restrained still-image motion so the final does
  not feel like a flat slideshow. Use Ken Burns style `zoom_in`, `zoom_out`, or
  small pan moves per consecutive still group, and write the chosen plan to
  `motion_plan.tsv`.
- Motion must be continuous across consecutive cues that reuse the same still.
  Do not restart the zoom/pan on every subtitle cue; restart only when the
  underlying image changes.
- Build still-image timelines from a narration-driven `script.tsv`, not from
  equal image durations, once the output is beyond a quick throwaway smoke.
  Each scene row must map `start`, `end`, `image`, `subtitle`, and `narration`.
- If BGM is used, include it in the HyperFrames project before Studio review so
  reviewers hear the actual voice/music balance in preview. Prefer Jamendo for
  generic BGM unless the user explicitly names another source.
- Do not render the final MP4 before HyperFrames Studio preview is approved.
  Before approval, work only on the draft project, `script.tsv`, subtitles,
  audio assets, lint/inspect, and snapshots.
- Use HyperFrames Studio as the human pre-render preview surface when HITL
  review is requested. The generated `hyperframes/index.html` is the draft that
  Studio previews; the final MP4 should be rendered only after the draft passes
  story, visual, subtitle, and timing review.
- Treat human review notes as first-class revision input. Write them to the
  output directory, regenerate only the rejected scenes, rerun xAI vision audit,
  rebuild the HyperFrames preview, and keep original stills until revised stills
  pass review.
- If HyperFrames Studio still shows old images after the draft was rebuilt,
  use the stale-preview recovery in `$hyperframes-preview`: verify served asset
  hashes, kill the old listener if needed, restart with `--force-new`, and if
  necessary create an isolated preview directory with new ports.

## Subtitle Rules

- `narration.txt` is canonical. The voice and subtitles must be based on the
  same text.
- Before generating xAI voice, run a subtitle/narration content audit. The
  audit must fail production if title/source text leaks into narration, the
  first cue is only a theme/title sentence, a cue starts with punctuation, a
  cue ends with a dangling connector, a protected name/phrase is split, or a
  rendered subtitle would exceed two lines.
- Keep the audit artifacts next to the video work files:
  `narration_clean_audit.json` and `subtitle_content_audit.json`.
- Subtitles may split narration into shorter readable lines, but must not
  summarize, rewrite, omit key clauses, or add explanatory content that is not
  spoken.
- Avoid Chinese punctuation in rendered subtitles: `，。？！、；：`.
- Prefer short subtitle lines over long complete sentences.
- Treat subtitle cues, not broad scene paragraphs or individual display lines,
  as the timing unit for voice and subtitle generation. In static
  FFmpeg review/production exports, split narration into short spoken cues
  before generating xAI voice, then synthesize one voice segment per cue and map
  still images across those cue durations.
- Prefer phrase-first Chinese cue splitting. Strong boundaries are `。！？`,
  medium boundaries are `，、；：`, and word boundaries are only a fallback for
  long phrases. Do not merge unrelated sentences just to hit a target cue count.
- It is acceptable for the spoken cue text to end at Chinese comma or semicolon
  pauses. Do not treat `，` or `；` as broken cue endings; rendered subtitles
  remove punctuation later. Only open quotes/brackets, split names, and
  dangling connectors should force a boundary repair.
- A cue must not start with punctuation. If segmentation leaves `，`, `。`,
  `？`, `！`, `、`, `；`, `：`, or a closing quote/bracket at the beginning of a
  cue, move that mark back to the previous cue before generating voice.
- Keep each spoken cue to one natural breath group: usually one short sentence
  fragment, around 12-28 Chinese characters. Slightly exceed that when needed
  to preserve a complete phrase or name.
- For Chinese narration, never split cue text by raw character count alone.
  Preserve natural word boundaries and names/titles, for example do not split
  `奔跑`, `熟練`, `榕樹下`, `江子翠`, or `全家人` across adjacent cues or
  rendered subtitle lines.
- Protect recurring proper nouns and character names before generating voice.
  If a story repeatedly uses names such as `麗蓉`, `阿忠`, or `青梅阿嬤`,
  include them in boundary checks so cue splitting never creates `麗 / 蓉`,
  `阿 / 忠`, or `青 / 梅`.
- Never leave a spoken cue ending with a dangling connector or incomplete
  predicate such as `讓`, `或是`, `每當`, `隨著`, `有`, `多`, `最`, or a
  subject-plus-adverb fragment such as `麗蓉就`. If the next word cannot be
  pulled into the current cue without making it too long, move the dangling
  tail into the next cue instead.
- Separate spoken cue length from rendered subtitle line length. A cue may be
  slightly longer to preserve a natural phrase, but each cue must render as one
  subtitle block: one ASS `Dialogue` event, at most two simultaneous lines
  joined with `\N`, each visible line around 14-16 Chinese characters. Do not
  split a single cue into sequential one-line subtitle events.
- If cue text changes, regenerate xAI TTS from the revised cue text. Do not
  patch only `subtitles.ass`; voice and subtitles must follow the same cue
  boundaries.
- Keep each subtitle visible for at least about 1.5 seconds.
- Target Chinese reading speed around 6 characters per second.
- Do not translate or rewrite proper nouns unnecessarily, for example OpenCL,
  Linux, and Fable.
- Dubbing/subtitle timing may lag behind the source video slightly, like
  synchronized interpretation.
- For generated narration, visible subtitles should usually lead the audible
  speech by about `0.20` to `0.30` seconds and hold about `0.10` seconds after
  the spoken phrase. If subtitles appear only after the voice begins, rebuild
  `subtitles.ass` with a small lead instead of asking reviewers to tolerate the
  lag.
- After regenerating the full xAI TTS track, do not reuse old subtitle or scene
  timing blindly. Re-detect pauses or re-time the full `subtitles.ass`; changing
  only the revised paragraph commonly causes global drift.
- If the dubbing is longer than the picture track, extend the video by freezing
  the final frame.
- If the source video has audio, keep it as low-volume bed audio and overlay
  the dubbed voice.
- In HITL review, the `字幕：` field is the main final human-edit entry point.
- Use short visual fades and a final hold/fade-out when the ending otherwise
  feels abrupt.
- Do not fade out the narration voice at the end. Let the final spoken line
  finish at full volume, then leave a short BGM-only tail and fade out the BGM
  and picture. For I2V HyperFrames drafts, use `--tail-hold` with
  `build_video_timeline.js`; the first `--audio` track is treated as voice and
  later audio tracks are treated as BGM/bed for final fade-out.
- Embed a real Chinese subtitle font into the HyperFrames project, for example
  `hyperframes/assets/fonts/PingFangTC.ttc`, and reference it with `@font-face`
  so Studio preview and render use the same glyph metrics. Treat
  `font_family_without_font_face` as a fixable preview issue for Chinese
  subtitle review.

### Subtitle Boundary Audit

Before treating a Chinese static production video as final, inspect
`script.tsv`, `narration.txt`, and `subtitles.ass` together.

- Confirm the first spoken cue starts the story itself, not the title. For
  example `麗蓉的江子翠童年回憶錄` belongs on the cover/title card or metadata,
  not in narration or subtitles.
- Confirm `narration_clean_audit.json` records any removed leading title or
  heading text, and `subtitle_content_audit.json` has `status: "pass"` before
  TTS/render.
- Scan adjacent cue boundaries for split words, phrases, and names. Common
  failures include `奔 / 跑`, `熟 / 練`, `榕樹 / 下`, `麗 / 蓉`, or a cue ending
  with a dangling function word such as `的`, `在`, `把`, `與`, `和`, `讓`,
  `或是`, `每當`, `多`, or `最`.
- Scan rendered ASS dialogue lines for visual length. The target is no line
  over 16 Chinese characters and no cue that visually becomes three or more
  lines. Each spoken cue should appear as one subtitle block, not a sequence of
  timed single-line fragments.
- Prefer moving the first word of the next cue into the previous cue when that
  preserves a name or phrase, even if the spoken cue becomes a few characters
  longer than the nominal 24-28 character target.
- If the previous cue is already too long, move its dangling tail into the next
  cue instead. This avoids `最 / 珍貴`, `多 / 吃點`, or `江子 / 翠` style
  boundaries while keeping the rendered block within two lines.
- After a boundary fix, rerun the full cue-driven render for that story and
  validate again. The final check should report zero known boundary issues and
  a readable MP4 via `ffprobe` or miniserve HEAD.

## Existing Still Assets Workflow

Use this route when the story already has still images, such as MemoryArk
storybooks. Existing stills can speed up drafting, but they still need
narration/image timing and story-fit audit.

1. Read the story text and inspect every existing still before building video.
2. Do not assume filename order or equal durations are story-correct. Create
   `script.tsv` first.
   If the source article has page markers such as `第 1/12 頁`, prefer
   page-aware mapping: split narration inside each page and keep every cue from
   that page on the matching page image. When there is one more image than page
   count, treat the first image as the cover/title image and start page 1 from
   the second image unless a manifest override says otherwise.
3. Write `narration.txt` as the spoken short-film script.
4. Split `narration.txt` into `subtitles.ass` without changing meaning.
5. Generate xAI OAuth voice from the exact `narration.txt`.
6. Measure the generated audio duration with `ffprobe`.
7. Build `script.tsv` using narration beat boundaries:

   ```text
   scene	start	end	image	subtitle	narration
   1	0.00	7.25	stills/scene_001.png	opening line	spoken paragraph
   ```

8. Reorder stills if needed so the visible image matches the narration at that
   moment. For example, a father-tea narration beat should show the father-tea
   image, not a later conflict image.
9. Use the `script.tsv` durations when calling `build_still_timeline.js`.
10. Keep source stills intact. Put normalized preview-ready copies under
    `outputs/<slug>/stills/`.
11. Run xAI vision audit on the stills. Existing assets may still fail due to
    text leakage, tone mismatch, implausible setting, exaggerated violence, or
    visual drift.
12. Run the subtitle boundary/content audit before voice/final render. For
    MemoryArk stories, include recurring names and place names in the boundary
    scan, and verify that source storybook titles are not spoken.
13. Open the HyperFrames Studio preview and get approval before rendering any
    final MP4.

For existing stills that are not 9:16, prefer a full-frame blurred background
with the original image contained in the center rather than cropping story
content off the sides.

## MemoryArk Presentation Profile

Use `presentation_profile: "memory_ark"` for MemoryArk storybook videos.
MemoryArk is page-based source material, so do not treat it like a generic pile
of still images.

The profile defaults are:

- `title_card_position: "end"`: start directly with the story, then show the
  cover/title card at the end.
- Loop-friendly output: no first-scene fade-in, no final picture fade-out, and
  no BGM fade-out.
- Page-aware image mapping: when an article has page markers such as
  `第 1/12 頁`, split narration inside each page and map every cue from that
  page to the matching storybook page image.
- Cover offset: when image count is page count plus one, treat the first image
  as the cover/title image and start page 1 from the second image.
- Sticky voice: random voice selection is recorded in `voice_selection.json`
  and reused on later renders unless explicitly overridden.
- BGM should be selected per story and reused on render-only revisions unless
  `refresh_bgm` is explicitly set.

For MemoryArk, `script.tsv` and `batch_summary.json` are required audit
artifacts. Confirm `image_mapping_mode` is `page-aware`, check
`content_image_offset`, resolve any `image_mapping_warning`, and run the
subtitle boundary/content audit before treating the video as final. If the
source lacks page markers and falls back to `uniform`, note that explicitly in
review notes.

## Static Production Requirements

Use these requirements when producing `final/<story-slug>-static-xai-voice-v1.mp4`.
The result should be suitable for public viewing even though it does not use
I2V motion.

- Drive the whole timeline from short subtitle cues. The xAI voice segment,
  subtitle PNG/ASS cue, and still-image hold must come from the same cue text.
- Do not include the story title or cover text in the spoken cue list. Use it
  only for the cover/title card, end card, metadata, and filenames.
- Run `narration_clean_audit.json` and `subtitle_content_audit.json` before
  voice generation. Production renders should stop if the content audit reports
  errors.
- Add a 1.5-2.5 second title card before narration starts.
- Build the title/opening card from a selected story image, usually the first
  still, with the story title as plain text. Do not use a standalone generated
  brand card and do not add "MemoryArk", "Menu React", or unrelated labels.
- Delay the narration voice until after the title card; BGM may begin at the
  title card.
- Add a 2-3 second end card or final credit/thanks card after narration and
  final story hold.
- If `title_card_position` is set to `end`, start narration immediately at
  `0.0`, do not render an intro title card, and replace the generic end card
  with the same cover/title card that would normally appear at the beginning.
  Do not show "感謝觀看" in this mode. Treat this as loop-friendly output: no
  first-scene fade-in, no final picture fade-out, and no BGM fade-out, so the
  final cover card can cut directly back to the opening story frame.
- Use image-change transitions only. Do not fade or transition between
  consecutive cues that reuse the same still.
- Use subtle fades around still changes, generally 0.2-0.35 seconds.
- Add subtle Ken Burns motion to still images: `zoom_in`, `zoom_out`, and small
  pan variants are acceptable. For publishable static videos, prefer
  HyperFrames/browser transform motion over FFmpeg scale/crop motion. Drive the
  transform from the HyperFrames timeline time, use a soft eased curve such as
  `easeInOutSine`, keep subtitles fixed on top of the moving image, and keep
  the amplitude visible. Start around 5-6% for normal publishable static
  videos. If human review says motion is still too weak, use a bold profile of
  about 20-25% amplitude. For this bold profile, pan distance should use the
  full amplitude against the frame width/height, not a reduced multiplier, so a
  22% setting really means about 22% horizontal/vertical travel. Keep the
  motion duration equal to the full consecutive image-group duration so the
  camera move lasts as long as the still exists; do not cap it shorter unless
  the reviewer explicitly asks for a faster push or pull.
- Treat FFmpeg scale/crop still-motion as a fallback for throwaway review
  exports only. Slow low-amplitude FFmpeg zoom/crop can produce visible
  stair-step motion on illustrated stills.
- Group consecutive cues that use the same image into one motion group. Store
  `motion`, `motion_offset`, and `motion_group_duration` in `script.tsv`, and
  keep a separate `motion_plan.tsv` for review.
- Render still-motion clips by consecutive image group, not by subtitle cue. A
  subtitle change alone must not restart zoom/pan or create a new rendered video
  clip. The concat list for a grouped static render should reference
  `image_group_###.mp4` clips, not per-cue `scene_###.mp4` clips.
- Apply subtitles after the still-motion timeline is assembled so subtitles can
  change without resetting image motion. Prefer ASS/libass when the local FFmpeg
  build supports the `subtitles` filter. If it does not, use cue PNG overlays as
  a compatibility fallback and record the slower render path in production
  notes.
- HyperFrames subtitle previews must not display multiple overlapping subtitle
  divs when ASS cues have lead/hold overlap. Either clamp cue end times before
  preview or render a latest-cue-only subtitle layer with a short fade-in, so
  one transition never shows two subtitle boxes on top of each other.
- Before committing a new static motion profile to final output, render a short
  HyperFrames sample or low-bitrate review MP4 and inspect actual playback over
  Tailscale/miniserve. Snapshot frames alone are not enough to judge motion
  smoothness.
- In normal static production, keep the final narration line at full volume,
  then leave a short BGM-only tail and fade out BGM/picture. In loop-friendly
  `title_card_position=end` mode, do not fade the BGM or picture at the end.
- Validate final output with ffprobe: H.264, yuv420p, 720x1280, 24 fps, AAC
  audio, readable duration, and `+faststart`.
- Create a contact sheet and keep `script.tsv`, `narration.txt`,
  `subtitles.ass`, `motion_plan.tsv`, `narration_clean_audit.json`,
  `subtitle_content_audit.json`, voice segment text sidecars, and
  `ffprobe_production.json` in the output directory for auditability.

## Scene Asset Package Workflow

Use this route for reusable scene-level still generation or redraw work. Do not
write one-off scripts for a single story unless the case truly has unique media
constraints.

The workflow is:

```text
style brief + story beats
  -> reference tasks
  -> scene task packages
  -> bounded parallel Grok generation/editing
  -> batched xAI vision audit
  -> contact/review bundle
  -> approved stills
  -> HyperFrames preview rebuild
```

Rules:

- Create stable reference assets before scene stills: character sheet, style
  board, location/era board, or approved existing image references.
- Reference assets must not contain labels, captions, names, logos, or readable
  text. If a model creates labeled character sheets, regenerate them before
  using them as scene references.
- Each scene task must be self-contained: `id`, output path, narration beat,
  visual intent, prompt, references, and audit criteria.
- Split references by role:
  - `style_references`: palettes, lighting, lens, medium, era, environment.
    These should not force a recurring person into the scene.
  - `character_references`: only for recurring characters that must remain
    recognizable across multiple scenes.
  - `references`: legacy catch-all, only when role separation is not needed.
- Keep xAI image edit references to at most 3 images per scene.
- Use bounded concurrency, usually 2 or 3. Do not fire every scene at once.
- Store attempts under a revisioned directory such as `stills_redraw_v2/`.
  Keep old stills until the replacement passes audit and human review.
- Use batched xAI vision audit after generation. A practical batch size is 3-4
  scenes because vision calls with many images can become harder to interpret.
- Promote only accepted outputs into `approved_stills/` or the active `stills/`
  path. Rejected scenes should remain in their attempt directory with audit
  output and prompt logs.
- Rebuild HyperFrames preview from approved or candidate stills. Do not render
  a final MP4 before Studio preview approval.
- For recurring people, prefer one generated character/reference sheet for that
  character and attach it only to scenes where that character appears.
  One-off people should normally use style references only.
- For existing-image redraws, references may include the old still for visual
  style, but the prompt must explicitly remove known defects such as readable
  text, exaggerated violence, broken proportions, or implausible settings.
- If old stills have the wrong tone, such as monochrome drift or violence, do
  not use them as direct references for the redraw. Use a clean style/character
  sheet plus approved color/style anchor stills instead.

Use the bundled runner for repeatable work packages:

```bash
.agents/skills/xai-static-voice-video/scripts/run_scene_asset_packages.js \
  --manifest outputs/my-video/scene_asset_manifest.json \
  --concurrency 2 \
  --skip-existing
```

Use `--dry-run` to validate and print planned commands only. It must not call
xAI.

The manifest shape is:

```json
{
  "output_dir": "outputs/my-video",
  "model": "grok-imagine-image-quality",
  "aspect_ratio": "9:16",
  "resolution": "1k",
  "concurrency": 2,
  "global_style_references": ["references/style_board.png"],
  "reference_tasks": [
    {
      "id": "style_sheet",
      "output": "references/style_sheet.png",
      "prompt": "Create a clean character and style reference sheet...",
      "references": ["stills/scene_001.png"]
    }
  ],
  "scene_tasks": [
    {
      "id": "scene_001",
      "output": "stills_redraw_v2/scene_001.png",
      "prompt": "Vertical cinematic storybook still...",
      "style_references": ["references/style_sheet.png"],
      "character_references": ["characters/paul.png"]
    }
  ],
  "audit": {
    "enabled": true,
    "batch_size": 4,
    "story": "Story and visual audit rules..."
  }
}
```

The runner writes `scene_asset_run_summary.json`, per-task stdout/stderr logs,
and `audit_scene_assets_batchNNN.json` files under the output directory.

## BGM Rules

- Prefer Jamendo for generic production BGM unless the user explicitly requests
  another music source.
- Select BGM per story based on the story tone. Do not treat one Jamendo track
  as the default for a whole batch unless every story intentionally shares the
  same tone and the user approves it.
- For batch static production, prefer automatic Jamendo selection:
  1. Read the cleaned story text and title.
  2. Infer a simple music profile such as nostalgic family memory, suspense,
     romance, journey, or calm narration.
  3. Search Jamendo with instrumental tags derived from that profile.
  4. Prefer playable instrumental tracks and prefer licenses without
     NoDerivatives restrictions when comparable candidates exist.
  5. Avoid reusing the same Jamendo track across unrelated stories in the same
     batch when other comparable candidates are available.
  6. Download the chosen track under `outputs/<slug>/music/`.
  7. Write `music_selection.json` with the query, tags, track id, artist,
     license, downloaded path, and selection reason.
- Fixed BGM paths should be explicit overrides only, not the normal production
  default. Keep a known local BGM only as a fallback for Jamendo outages or
  user-approved special cases.
- Use `build_static_review_mp4.js --music-only` when validating BGM selection
  before spending time on voice synthesis or MP4 rendering.
- Record the Jamendo track id, track name, artist, downloaded path, and mix
  volume in `production_notes.md`.
- Use low BGM volume under narration, usually `0.12` to `0.18`.
- Put the BGM into the HyperFrames project with `--audio <file>:<volume>` before
  Studio review. Do not wait until final FFmpeg packaging to add music.
- If Jamendo is unavailable, state that clearly before using already-approved
  local music assets.

## Static Workflow

1. Write a shot plan with a fixed visual style and concise dialogue timing.
2. Generate one character sheet per recurring character with front, side, and
   three-quarter views on a plain background.
3. Generate scene stills with Grok image editing. Pass the relevant character
   sheet(s), and at most one style reference, because xAI image editing supports
   up to 3 source images.
4. Put narration/dialogue text in a UTF-8 text file. Do not explain the joke;
   leave timing around the punchline.
5. Generate narration/dialogue audio with `shand xai voice probe` from the exact
   `narration.txt`. If BGM is used, prepare it before HyperFrames Studio review
   so the draft can be reviewed with the intended sound bed.
6. Write `subtitles.ass` from `narration.txt` with short visible subtitle lines.
   Keep subtitles to the played timing and do not add joke explanations or
   independent summaries.
7. Audit stills with `shand xai image audit-story`. The audit must use an xAI
   OAuth vision-capable model and check story fit, character consistency,
   spatial relationships, unwanted text/speech bubbles, and whether phone-call
   scenes are cross-cut instead of showing separated callers physically
   together. It must also check animal anatomy and reject extra limbs/hands.
   For story scenes, it must also check background plausibility: stable
   geography, consistent lighting, reasonable crowd density, natural camera
   angle changes, and no sudden style/location drift.
8. Build a HyperFrames still-image timeline project from those generated stills
   with `scripts/build_still_timeline.js`. Use the scene ordering and durations
   in `script.tsv` so each still matches the narration beat. The script copies
   stills into
   `hyperframes/assets/stills/` and preview audio into
   `hyperframes/assets/audio/` so Studio, snapshot, and render can load assets
   from inside the project directory.
9. For HITL review, open the generated HyperFrames project in Studio. Do not
   render the final MP4 until the Studio draft is approved:

   ```bash
   cd outputs/<slug>/hyperframes
   npx --yes hyperframes@0.6.55 lint
   npx --yes hyperframes@0.6.55 compositions
   npx --yes hyperframes@0.6.55 preview --no-open --port 3012
   npx --yes hyperframes@0.6.55 inspect --json > ../hyperframes_inspect.json
   npx --yes hyperframes@0.6.55 snapshot --describe false
   ```

   Studio is the timeline, subtitle, and visual timing review surface. It does
   not replace the xAI vision audit or final ffprobe validation.
10. After Studio approval, run `scripts/render_static_voice_video.sh` to mux
   audio.
   `build_still_timeline.js` automatically overlays
   `outputs/<slug>/subtitles.ass` into the HyperFrames timeline when that file
   exists.
11. Verify the final MP4 has:
   - H.264 video
   - yuv420p
   - intended dimensions, usually 720x1280
   - stable 24 fps
   - AAC audio
   - duration long enough for the xAI voice track
12. Inspect `preview_frame.jpg`.

## Timing QA

Before presenting a preview as reviewable, sample key frames from the
HyperFrames draft by using `hyperframes snapshot` or Studio inspection. Do not
render a final MP4 just to do preview QA:

- opening frame matches the opening narration
- each named character or event appears while that character or event is spoken
- no later story image appears during an earlier narration beat
- the ending image matches the spoken conclusion
- subtitles are readable and match the spoken text
- BGM is audible but below the voice

Write the draft timing map to `script.tsv`. If QA finds a mismatch, adjust
`script.tsv` and rebuild the HyperFrames project before asking for HITL review.

Example QA extraction:

```bash
cd outputs/<slug>/hyperframes
npx --yes hyperframes@0.6.55 snapshot --describe false
```

## HITL Audit Policy

The pre-render HITL gate is:

1. Human reviews story beat order, stills, subtitles, and timing in
   HyperFrames Studio.
2. Human or automated timing QA checks that the spoken content, subtitle, and
   current image describe the same beat.
3. xAI OAuth vision audit checks story fit, visual consistency, spatial
   relationships, text leakage, tone, setting plausibility, and anatomy.
4. `hyperframes inspect --json` checks layout and overflow issues.
5. Final `ffprobe` validation checks the produced MP4.

When the human reviewer rejects a scene, record the rejection as structured
review notes under `outputs/<slug>/`, regenerate only the affected stills with
the same character and style references, and keep both the original and revised
files until the revised draft passes Studio review.

## I2V Upgrade Workflow

Use this only when the user explicitly asks for I2V or animation, and only
after the static stills pass story and anatomy audit. If the user asks for a
"video" without saying I2V, keep the static workflow.

1. Treat each approved still as the source image and first frame.
2. Generate one short I2V clip per still with `shand xai video i2v`.
3. Prompts should request small motion only: breathing, blinking, hand/phone
   micro-movement, slight camera drift, and forest light movement. Include
   "preserve the exact first frame composition" and "no extra limbs or hands".
4. Build a HyperFrames video timeline from the I2V clips using the same
   narration-driven `script.tsv`, `subtitles.ass`, xAI voice, BGM, fade
   settings, and embedded Chinese subtitle font as the approved static preview.
   Do not regress subtitle lead/hold timing or font-face setup during the I2V
   upgrade.
5. I2V clips may be shorter than the narration beat, commonly about four
   seconds. Let the HyperFrames I2V timeline loop or extend the clip to match
   the approved scene duration instead of asking xAI to generate very long
   clips for long narration beats.
6. Strip native audio from I2V clips with FFmpeg before timeline assembly. Do
   not rely on prompt wording or HTML `muted` alone, because generated clips can
   carry AAC sound effects.
7. Validate clips with ffprobe, extract mid-frames/contact sheets, and run xAI
   vision audit on sampled I2V frames before presenting the I2V Studio preview.
8. When a narration beat is split into chained parts, such as
   `scene_001_part01` and `scene_001_part02`, do not add transition/fade
   animation at the internal split point. Keep normal scene-to-scene fades and
   final fade-out.
9. For narration beats longer than xAI's single I2V duration, split the beat
   into chained parts and use the first part's tail frame as the next part's
   source image. For beats between about 4 and 15 seconds, prefer generating a
   matching-duration clip instead of looping a 4-second clip. Keep a TSV plan,
   per-task logs, and `--skip-existing` support so failed runs can resume.
10. Use bounded parallel I2V generation. Default to concurrency `2`; only raise
    it after successful runs because xAI publishes model rate limits but not a
    stable public maximum for simultaneous video jobs.
11. Do not render the final I2V MP4 before HyperFrames Studio preview approval.

Use the bundled timed I2V runner for repeatable plans:

```bash
.agents/skills/xai-static-voice-video/scripts/run_i2v_plan.js \
  --plan outputs/my-video/i2v_plan.tsv \
  --prompts outputs/my-video/i2v_prompts.json \
  --output-dir outputs/my-video \
  --concurrency 2 \
  --skip-existing
```

The plan TSV should contain `item`, `timeline_duration`,
`generation_duration`, `input_image`, `output`, `mode`, and `note`. The runner
must write per-item logs and a summary JSON so the run can be audited and
resumed.

## Review MP4 Workflow

Use this when HyperFrames Studio is too slow over Tailscale or the reviewer
only needs to watch the current draft. A review MP4 is not final approval
rendering; it is a lightweight artifact for HITL review.

- Prefer FFmpeg for low-bitrate review exports when the draft is already a
  linear set of I2V clips plus `subtitles.ass`, xAI voice, and BGM. HyperFrames
  Studio remains the editable draft surface, but browser rendering is slower
  and can be sensitive to sparse video keyframes.
- Keep review exports under `outputs/<slug>/review/`.
- Name review exports `<story-slug>-static-review-low-540p.mp4` for static
  drafts and `<story-slug>-i2v-review-low-540p.mp4` for I2V drafts.
- Use 540x960 portrait, H.264 yuv420p, AAC, `-movflags +faststart`, and a low
  bitrate around 600-800 kbps video plus 64-96 kbps audio.
- Ensure the review MP4 contains only the intended final mix: xAI voice plus
  optional BGM. It must not include xAI I2V clip-native audio.
- After creating the review MP4, run `ffprobe`, extract a few QA frames, and
  create a small contact sheet before sharing it.
- Share the review MP4 as a static file over Tailscale or HTTPS. Do not expect
  a remote HyperFrames Studio session over Tailscale to play a full video
  timeline smoothly.

Example low-bitrate transcode from an already rendered draft source:

```bash
ffmpeg -hide_banner -y -i outputs/my-video/review/source.mp4 \
  -vf "scale=540:960:flags=lanczos" \
  -c:v libx264 -preset veryfast -profile:v main -level 3.1 -pix_fmt yuv420p \
  -b:v 650k -maxrate 850k -bufsize 1300k \
  -c:a aac -b:a 80k -ac 2 \
  -movflags +faststart \
  outputs/my-video/review/my-video-review-low-540p.mp4
```

## Script

Generate a HyperFrames timeline from Grok stills:

```bash
.agents/skills/xai-static-voice-video/scripts/build_still_timeline.js \
  --audio outputs/my-video/narration_xai_eve.mp3 \
  --audio outputs/my-video/music/jamendo_bgm.mp3:0.18 \
  --fade 0.25 \
  --final-fade 1.5 \
  outputs/my-video \
  outputs/my-video/stills/scene_001.png:4 \
  outputs/my-video/stills/scene_002.png:4 \
  outputs/my-video/stills/scene_003.png:4.5

cd outputs/my-video/hyperframes
npx --yes hyperframes@0.6.55 render --output ../timeline_hyperframes.mp4 --fps 24
```

Build a HyperFrames timeline from I2V clips:

```bash
.agents/skills/xai-static-voice-video/scripts/build_video_timeline.js \
  --audio outputs/my-video/narration_xai_eve.mp3 \
  --audio outputs/my-video/music/jamendo_bgm.mp3:0.18 \
  --fade 0.25 \
  --final-fade 1.5 \
  --tail-hold 2.5 \
  outputs/my-video \
  outputs/my-video/i2v/scene_001.mp4:4 \
  outputs/my-video/i2v/scene_002.mp4:4 \
  outputs/my-video/i2v/scene_003.mp4:4

cd outputs/my-video/hyperframes_i2v
npx --yes hyperframes@0.6.55 render --output ../timeline_i2v_hyperframes.mp4 --fps 24
```

`build_video_timeline.js` strips native audio from I2V clips before copying
them into the HyperFrames project. It also disables fades at internal chained
part boundaries named like `_part01` / `_part02`, while preserving normal
scene-to-scene fades and final fade-out. When `--tail-hold` is used, the final
shot extends past the narration so only BGM/bed audio fades out after the voice
has finished.

Render the final voice mux from the repository root:

```bash
SHAND_BIN=./shand .agents/skills/xai-static-voice-video/scripts/render_static_voice_video.sh \
  outputs/my-static-video/timeline_hyperframes.mp4 \
  outputs/my-static-video/narration.txt \
  outputs/my-static-video \
  eve \
  zh \
  my-static-video-grok-ref-xai-voice-v1.mp4
```

If `SHAND_BIN` is unset, the script builds a temporary `shand` binary in the
output directory.

Outputs:

- `narration_xai_<voice>.mp3`
- `final/<story-slug>-static-xai-voice-v1.mp4` for static production output
- `preview_frame.jpg`
- `ffprobe.txt`

Use `shand xai image generate` for the first character/style references and
`shand xai image edit` for scene stills that need consistent recurring
characters.

Example character and scene commands:

```bash
shand xai image generate \
  --prompt "cute moose character reference sheet, front side and three-quarter views, no text" \
  --output outputs/my-video/characters/moose_sheet.png

shand xai image edit \
  --prompt "the same moose walks alone in a forest, no text" \
  --reference outputs/my-video/characters/moose_sheet.png \
  --output outputs/my-video/stills/scene_001.png

shand xai image audit-story \
  --story "Moose gets lost and calls giraffe by phone; final punchline is cross-cut, not co-located." \
  --scene outputs/my-video/stills/scene_001.png \
  --scene outputs/my-video/stills/scene_002.png \
  --scene outputs/my-video/stills/scene_003.png \
  --scene outputs/my-video/stills/scene_004.png \
  --scene outputs/my-video/stills/scene_005.png \
  --output outputs/my-video/audit_xai.json

shand xai video i2v \
  --image outputs/my-video/stills/scene_001.png \
  --prompt "Preserve the exact first frame composition. Gentle storybook motion, slow camera drift, subtle breathing and forest light. No text. No extra limbs or hands." \
  --duration 4 \
  --aspect-ratio 9:16 \
  --resolution 720p \
  --output outputs/my-video/i2v/scene_001.mp4
```

## Notes

- If the generated audio is longer than the timeline, the script pads the final
  visual by freezing the last frame so the punchline is not cut off.
- If a phone-call scene shows both callers standing in the same physical place,
  regenerate that still before final packaging. Prefer a reverse angle,
  close-up, or split-screen composition that clearly communicates remote
  contact.
- Store character sheets under `outputs/<slug>/characters/` and scene stills
  under `outputs/<slug>/stills/`.
- Keep reference prompts explicit: name the same character, body shape, colors,
  accessories, antler/neck proportions, and cartoon style every time.
- Use `--voices` or `--random` manually with `shand xai voice probe` only when
  testing voice selection; production rough cuts should record the selected
  voice in the output path or metadata.
