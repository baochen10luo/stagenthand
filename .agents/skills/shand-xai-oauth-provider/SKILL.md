---
name: shand-xai-oauth-provider
description: Use xAI OAuth as Shand's default model provider adapter for Grok image generation, image editing, vision audit, TTS, I2V, and xAI-native video capabilities without using local model fallbacks.
---

# Shand xAI OAuth Provider

Use this skill when the selected provider is `xai-oauth`, including the default
Shand pipeline provider. This skill owns xAI OAuth capability adapter behavior,
not video workflow routing.

## Capabilities

Expose these capabilities when the account supports them:

- Grok image generation and image editing.
- Vision audit for stills and sampled video frames.
- TTS for story narration.
- I2V from approved first frames.
- xAI-native video generation when the requested workflow is native video.

Do not call local models, browser automation, or API-key providers from this
adapter. If OAuth cannot provide a requested capability, fail early.

## Metadata

Record provider metadata in every paid or remote model artifact:

- `provider: xai-oauth`
- `auth: oauth`
- `model`
- `capability`
- `request_id`
- `status`

Use `xai_manifest.json` or the workflow manifest as the source of truth for
xAI-native outputs.

Read [references/capabilities.md](references/capabilities.md) before adding or
renaming xAI capability mappings.
