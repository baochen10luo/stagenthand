---
name: aiark-pipeline
description: Compatibility wrapper for older StagentHand pipeline requests. Use shand-pipeline, shand-video-core, and provider-specific shand skills for current pipeline work.
---

# AIARK Pipeline

Compatibility wrapper.

For new pipeline work, load:

- `shand-pipeline` for routing and default provider selection.
- `shand-video-core` for shared media contracts.
- `shand-static-video` for publishable still-image videos.
- `shand-i2v-video` for I2V upgrades.
- `shand-xai-oauth-provider` for the current default xAI OAuth adapter.

Do not add new pipeline rules here. Update the `shand-*` skills instead.
