# Pipeline Definitions

Pipeline definitions are lightweight CLI presets for `shand pipeline`.

Use one by name:

```bash
echo "故事內容" | shand pipeline --pipeline-def xai-short-drama --skip-hitl
```

CLI flags override manifest defaults.

Supported fields:

```yaml
name: xai-short-drama
version: "1.0"
category: short_drama
description: Default xAI OAuth native short-drama pipeline.
defaults:
  video_backend: xai_oauth
  format: portrait
  language: zh-TW
  panels: 0
  episodes: 1
  batch_concurrency: 2
```

`pipeline_defs/*.yaml` does not define a dynamic stage engine yet; it only keeps
workflow defaults out of Go code.
