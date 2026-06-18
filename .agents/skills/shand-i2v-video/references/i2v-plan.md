# I2V Planning

Use one row per I2V item in `i2v_plan.tsv`.

Recommended columns:

- `item`: stable id such as `scene_004_part01`.
- `timeline_duration`: duration used in the edited video.
- `generation_duration`: provider clip duration.
- `input_image`: approved still or extracted tail frame.
- `output`: target clip path.
- `mode`: `direct`, `tail-chain`, or `reuse`.
- `note`: reason for split or reuse.

For clips longer than the provider limit, split the narration beat. Generate
part one from the approved still, extract its tail frame, then generate part two
from that tail frame. Keep prompts consistent across parts.

Use bounded concurrency. Default to 2 unless the provider policy and account
state support more concurrent jobs.
