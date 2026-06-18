# Static Production Rules

Static final videos must be publishable, not rough slideshows.

- Start from the story when `title_card_position` is `end`; show the cover card
  at the end instead of a generic thanks card.
- For regular stories, use a story image as the title card background.
- Do not add MemoryArk, Menu React, or framework labels unless requested.
- Add transitions only when the underlying still changes.
- Avoid transitions between consecutive cues that reuse the same still.
- Keep subtitles and voice driven by the same `script.tsv`.
- Include BGM in the HyperFrames preview, not only in final FFmpeg muxing.
- Keep source stills intact and write normalized assets under the output dir.
- For MemoryArk source pages, map page markers to matching images and record
  `image_mapping_mode`.
