# I2V Planning

Use the global `grok-i2v` skill as the canonical provider-level plan schema and
runner. This reference adds Shand and MemoryArk timing fields on top of that
generic contract.

Use one row per I2V item in `i2v_plan.tsv`.

Recommended columns:

- `item`: stable id such as `scene_004_part01`.
- `timeline_duration`: duration used in the edited video.
- `generation_duration`: provider clip duration.
- `input_image`: approved still or extracted tail frame.
- `output`: target clip path.
- `mode`: `direct`, `tail-chain`, or `reuse`.
- `note`: reason for split or reuse.

For MemoryArk redraw, the plan must be voice-timed after TTS/STT audit. Include
these extra columns when available:

- `source_cue_ids`: script cue ids covered by this I2V item.
- `voice_start` / `voice_end`: actual approved narration timing.
- `subtitle_text`: visible subtitle text, including any style cleanup such as
  punctuation stripping.
- `narration_text`: TTS text used to produce the voice.
- `timing_source`: e.g. `approved_voice_segments`, not `fixed_review_seconds`.

For clips longer than 15 seconds, split the narration beat. Generate
part one from the approved still, extract its tail frame, then generate part two
from that tail frame. Keep prompts consistent across parts.

Use bounded concurrency 1 for the current xAI OAuth account unless a live
preflight proves that a higher value is safe.
