# Static Production Rules

Static final videos must be publishable, not rough slideshows.

- Start from the story when `title_card_position` is `end`; show the cover card
  at the end instead of a generic thanks card.
- For MemoryArk title-at-end outputs, append the opening story home/cover image
  after narration ends. Keep voice stopped during this card and let BGM continue
  as the only audio bed. Use the first source image as the cover when there is
  no separate cover asset; for page-offset storybooks, use `storyPic_00001` as
  the cover and start narration from the next story page.
- For MemoryArk static v5 title-at-end outputs, render the story title on that
  final cover card with `build_still_timeline.js --end-card-title`. Use only the
  story title text, not MemoryArk, Menu React, framework labels, or a generic
  thanks message.
- The accepted MemoryArk static v5 final shape is: no opening title card, story
  starts immediately, a 3-second ending cover card with the story title appears
  after narration, narration is silent during that card, BGM continues and loops
  if needed, and the ending does not fade out when a loop-friendly return to the
  opening frame is desired.
- For regular stories, use a story image as the title card background.
- Do not add MemoryArk, Menu React, or framework labels unless requested.
- Add transitions only when the underlying still changes.
- Avoid transitions between consecutive cues that reuse the same still.
- For HyperFrames still motion, pass one scene per consecutive image group into
  `build_still_timeline.js`, not one scene per subtitle cue. Keep subtitles
  independent in `subtitles.ass`. This lets `zoom_in`, `zoom_out`, and pan
  motions run continuously over the whole image group instead of resetting or
  becoming `none` after the first cue.
- Keep subtitles and voice driven by the same `script.tsv`.
- Rebuild `subtitles.ass` from `script.tsv` for render-only revisions; do not
  copy stale ASS files that may contain hard-cut cue fragments.
- Audit the final ASS for overlapping events, dangling line endings, and
  protected phrase splits before preview or render.
- For subtitle-only fixes, rebuild ASS and HyperFrames preview first, then
  produce a low-bitrate review MP4 before spending time on full production
  renders.
- Include BGM in the HyperFrames preview, not only in final FFmpeg muxing.
- For MemoryArk static v4 outputs, render motion and subtitles through
  HyperFrames first. FFmpeg may downscale or package the rendered MP4, but must
  not be the primary still-motion renderer via per-image clip concat.
- For MemoryArk static v5 outputs, target 150-180 seconds. Run a duration gate
  before TTS: estimate narration length from `script.tsv` or text length, and
  if the projected total falls outside 150-180 seconds, rewrite to a tighter or
  fuller narration before generating voice. Prefer preserving the core
  emotional arc, source sequence, named relationships, and ending cover card
  while cutting repeated adjectives, secondary beats, and explanatory filler.
- For xAI Chinese TTS, use recent story measurements when available. If no
  story-specific measurement exists, budget around 4.5 Chinese characters per
  second and reserve 2-3 seconds for the ending cover card. A 150-180 second
  MemoryArk target usually means about 660-800 narrated Chinese characters.
- For batch review convenience, create a single review folder containing
  symlinks or copies for every story's low MP4, full MP4, contact sheet, and a
  small `index.html` gallery. Prefer this over asking reviewers to navigate
  each story output directory separately.
- For production batch review, keep the gallery stable across revisions and
  overwrite the same meaningful v5 final filenames after fixes. Reviewers should
  be able to refresh one `index.html` page and see the current full MP4, ending
  cover screenshot, duration, and validation status.
- For MemoryArk redraw stills before I2V, use `source_locked_v2`: each generated
  scene image-edit task uses its direct source still as the only image input
  unless the manifest is explicitly hand-curated. Story-level style/main
  reference assets are review-only by default; do not pass them into scene
  redraws unless a scene task explicitly lists `style_references` or
  `character_references`. Review direct source, character/style inputs, and
  output before admitting a redraw still into I2V.
- Before MemoryArk redraw reruns, append a short implementation plan to the
  batch `redraw_implementation_log.md`: request, exact scenes, prompt/policy
  changes, whether images will be regenerated, validation to run, and the stop
  point. Update the result after validation.
- Keep source stills intact and write normalized assets under the output dir.
- For MemoryArk source pages, map page markers to matching images and record
  `image_mapping_mode`.
- For MemoryArk page-offset storybooks, record the checks
  `first_story_image_is_not_cover`, `end_card_uses_cover`,
  `hyperframes_grouped_scene_count`, and `hyperframes_zoom_pan_enabled` in
  validation metadata.
