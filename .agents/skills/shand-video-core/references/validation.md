# Validation Checklist

Before delivery:

- Run `ffprobe` and confirm the MP4 is readable.
- Confirm dimensions match target format, usually 720x1280 portrait.
- Confirm fps is stable, usually 24.
- Confirm duration matches `script.tsv` plus intro/outro/tail holds.
- Confirm audio streams match the intended voice/BGM mix.
- Confirm subtitles are present and do not overlap.
- Confirm `narration.txt`, `script.tsv`, `subtitles.ass`,
  `voice_selection.json`, and run manifest exist for voiced outputs.
- Confirm provider, model, auth mode, request ids, and status are recorded for
  remote model calls.
