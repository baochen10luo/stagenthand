---
name: shand-pipeline
description: Route Shand video production work across provider adapters and render modes. Use before choosing between static still videos, I2V upgrades, xAI-native video shots, HyperFrames preview, review MP4s, final renders, or upload/posting workflows.
---

# Shand Pipeline

Use this skill as the router before video pipeline work in this repo. It owns
workflow selection, not model API details.

## Provider Contract

Set `default_provider: xai-oauth` unless the user explicitly requests another
provider. Resolve the provider first, then call the matching capability adapter.

Do not silently fall back to local models, browser automation, Remotion, or
legacy providers. If the selected provider cannot satisfy the requested
capability, fail early and explain the missing capability.

Provider-specific rules live in:

- `shand-xai-oauth-provider` for the current xAI OAuth default.
- future provider skills for other model backends.

## Route Selection

- For voiced still-image videos, load `shand-static-video` and
  `shand-video-core`.
- For I2V upgrades from approved stills, load `shand-i2v-video` and
  `shand-video-core`.
- For xAI-native video shot generation, use the provider capability adapter and
  keep `xai_manifest.json` as the source of truth.
- For preview before final render, use `hyperframes-preview`.
- For sharing previews, use `miniserve-share` or `tailscale-local-preview`.

## Default Flow

```text
story input
  -> provider resolver
  -> capability adapter
  -> HyperFrames draft/timeline
  -> optional HyperFrames Studio preview
  -> FFmpeg mux/finalization
  -> ffprobe validation
```

## Artifacts

Write provider identity, model, auth mode, capability, request ids, status, and
validation results to the run manifest. See
[references/artifacts.md](references/artifacts.md) for the required fields.
