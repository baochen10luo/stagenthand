---
name: xai-static-voice-video
description: Compatibility wrapper for older requests that mention xAI static voiced videos. Use shand-static-video, shand-video-core, and shand-xai-oauth-provider for the current workflow.
---

# xAI Static Voice Video

Compatibility wrapper.

For new work, load:

- `shand-pipeline` to route the workflow.
- `shand-static-video` for still-image story video production.
- `shand-video-core` for narration, subtitle, audio, render, and validation
  contracts.
- `shand-xai-oauth-provider` for the default xAI OAuth capability adapter.

Do not add new workflow rules here. Update the `shand-*` skills instead.
