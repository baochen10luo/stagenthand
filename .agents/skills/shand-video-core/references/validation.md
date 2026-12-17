# Validation Checklist

Before delivery:

- Run `ffprobe` and confirm the MP4 is readable.
- Confirm dimensions match target format, usually 720x1280 portrait.
- Confirm fps is stable, usually 24.
- Confirm duration matches `script.tsv` plus intro/outro/tail holds.
- For HyperFrames final renders, compare `ffprobe` format duration with the
  declared timeline duration in render inputs or validation metadata. Treat a
  difference over 0.25 seconds as a sync bug unless there is a documented
  encoder-padding reason.
- Confirm audio streams match the intended voice/BGM mix.
- Confirm subtitles are present and do not overlap.
- Confirm subtitle audit status is pass and the ASS was rebuilt from the current
  `script.tsv`.
- For MemoryArk burned subtitles, confirm explicit two-line wrapping on long
  Chinese cues with an extracted contact sheet; do not approve a render where
  long subtitle text touches or clips at the left/right edge.
- Confirm cue-by-cue STT pronunciation audit exists for voiced MemoryArk
  outputs. Record provider/model, pass/review/fail counts, and specific cue ids
  needing re-voice; keep provider tokens out of manifests and logs.
- For local cue re-voice repairs, confirm the replacement fits its locked cue
  window, trailing silence preserves downstream timing, and STT passes on the
  cue extracted from the final voice/BGM mix.
- For still-image HyperFrames motion, confirm the rendered HTML/timeline uses
  one scene per consecutive image group and that story scenes have non-`none`
  motion when zoom/pan is expected.
- For Mandarin Chinese TTS through xAI OAuth, confirm metadata records
  Traditional Chinese script text separately from the provider TTS language,
  and that the provider request language is the supported xAI code `zh`.
- Confirm `narration.txt`, `script.tsv`, `subtitles.ass`,
  `voice_selection.json`, and run manifest exist for voiced outputs.
- Confirm provider, model, auth mode, request ids, and status are recorded for
  remote model calls.
- For MemoryArk v5 production batches, confirm every story has a stable review
  gallery entry with final MP4, ending cover screenshot, duration gate, subtitle
  audit, and validation JSON.
