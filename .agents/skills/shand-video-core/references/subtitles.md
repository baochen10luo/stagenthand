# Subtitle And Narration Contract

Use short cue text as the shared unit for voice and subtitles.

- Strip story titles, source labels, and chapter headings from narration.
- Keep removed metadata in `narration_clean_audit.json`.
- Generate `script.tsv` before TTS for production, then synthesize voice from
  the cue text.
- When a project requires punctuationless visible subtitles, keep a separate
  subtitle text with punctuation stripped; do not strip punctuation from the TTS
  narration text solely for visual style.
- Keep each cue to a natural breath group, usually 12-28 Chinese characters.
- Render each cue as one subtitle block with at most two visible lines.
- For 9:16 Shorts, keep subtitles in the lower-middle safe area: about 17.5%
  above the bottom, or ASS `MarginV` about 224 for 720x1280 renders.
- For MemoryArk 720x1280 burned subtitles at 48px, do not rely on libass
  auto-wrapping for Chinese. Insert explicit `\N` line breaks for visible
  subtitles longer than about 12-13 Chinese characters per line. Prefer the
  narration punctuation boundary first, then a semantic split that does not
  break words such as `感到`, `父母`, `時鐘`, or protected names.
- If a narration cue is too long for two readable lines, split it into natural
  timed sub-cues instead of letting the browser auto-wrap to three or four
  lines.
- Avoid splitting names and protected phrases.
- Do not start a cue with punctuation.
- Do not leave a cue ending with dangling words such as `讓`, `或是`, `每當`,
  `最`, `多`, `在`, `把`, or `的`.
- Let subtitles lead speech by about 0.20-0.30 seconds when practical.
- Do not add per-cue pause or tail padding to subtitle/timeline timings unless
  the same silence is physically inserted into the narration audio. Otherwise
  subtitles will drift later by the accumulated padding in the middle and end of
  the video.
- Ensure the final `subtitles.ass` has no overlapping `Dialogue` events.
- For final approval, extract a contact sheet from the longest subtitle cues
  after burning subtitles. Treat any edge clipping as a render bug; fix by
  explicit `\N` wrapping and reburn without rerunning I2V.
- Run final ASS audit after rendering inputs are assembled; auditing only the
  source cue list is not enough.
- If cue text changes, regenerate TTS and subtitle timing together.
