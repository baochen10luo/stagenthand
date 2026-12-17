# Worker Notes

## Commands Used

- Read local routing guidance:
  - `sed -n '1,240p' /Users/baochen10luo/PaultoDo/agents/stagenthand/.agents/skills/shand-pipeline/SKILL.md`
- Listed phase-01 directories:
  - `find /Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01 -maxdepth 2 -type d | sort`
  - `find /Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01/stories -maxdepth 2 -type d | sort`
- Checked memoryark review outputs:
- `find outputs -maxdepth 4 -type d \( -path '*memoryark*' -o -path '*MemoryArk*' \) | sort`
  - `find outputs/review/memoryark-static-v4-subtitles-latest -maxdepth 3 -type f -o -type l | sort`
  - `ls -la outputs/review && ls -la outputs/review/memoryark-static-v4-subtitles-latest`
  - `sed -n '1,220p' outputs/review/memoryark-static-v4-subtitles-latest/review_manifest.json`
- `for f in outputs/review/memoryark-static-v4-subtitles-latest/*-inputs.json; do printf '%s\n' "$f"; sed -n '1,180p' "$f"; done`
- Checked phase-01 publish side files:
  - `find /Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-01/publish/video-output -maxdepth 2 -type f -o -type l | sort`
- Generated the inventory data with a read-only Node script that walked `phase-01/stories`, counted image extensions under `storybook/` and `aifilm/`, listed `.txt`, `.md`, and `.srt` files, and matched current v4 outputs by `end_card_image` in the v4 `inputs.json` files.
- Created workspace:
  - `mkdir -p .agent-work/phase01-memoryark-prep`

## Matching Logic

- `has_current_v4_output` is true only when an input manifest under `outputs/review/memoryark-static-v4-subtitles-latest` points its `end_card_image` into a `phase-01/stories/<folder>` path.
- This marks `memoryark-grandma-scam`, `memoryark-love-password-joan`, and `memoryark-pingtung-to-taipei` as current phase-01 v4 outputs.
- `memoryark-jiangzicui-childhood` and `memoryark-wall-sakura-flavor` are present in the same latest v4 review folder, but their inputs point to `phase-02/stories`, so they were excluded from phase-01 completion counts.

## Uncertainties

- The manifest treats `.txt`, `.md`, and `.srt` as text files. Audio files, PDFs, HTML, and JSON sidecars are not included in `text_files`.
- `aifilm_image_count` counts all `.png`, `.jpg`, `.jpeg`, and `.webp` files under `aifilm/`, including reference/tone images if present.
- Story `11_銓子_戚大哥感恩妻子的故事` has `storybook/artivle.txt`; this looks like a typo but was not changed.
- Story `14_陳保羅_鏽蝕的榮光｜尹爺爺的故事` has publish description files under `phase-01/publish/video-output`, but no matched current v4 output was found in `outputs/review/memoryark-static-v4-subtitles-latest`.
- No render, external API call, revert, or existing pipeline/skill file change was performed.
