# Subtitle And Narration Contract

Use short cue text as the shared unit for voice and subtitles.

- Strip story titles, source labels, and chapter headings from narration.
- Keep removed metadata in `narration_clean_audit.json`.
- Generate `script.tsv` before TTS for production, then synthesize voice from
  the cue text.
- Keep each cue to a natural breath group, usually 12-28 Chinese characters.
- Render each cue as one subtitle block with at most two visible lines.
- Avoid splitting names and protected phrases.
- Do not start a cue with punctuation.
- Do not leave a cue ending with dangling words such as `讓`, `或是`, `每當`,
  `最`, `多`, `在`, `把`, or `的`.
- Let subtitles lead speech by about 0.20-0.30 seconds when practical.
- If cue text changes, regenerate TTS and subtitle timing together.
