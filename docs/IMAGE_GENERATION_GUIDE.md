# Image Generation Guide (nano-banana-2)

This document outlines how StagentHand handles image generation and character consistency using the `nano-banana-2` (Gemini-based) provider.

## Provider Overview

- **Provider**: `nanobanana`
- **Model**: `nano-banana-2`
- **Mechanism**: Gemini 2.0 Flash (via Zeabur/OpenClaw proxy)
- **Strengths**: High performance, multi-modal input support (image reference), large free tier.

## Character Consistency

StagentHand maintains character consistency across panels using the "Reference Image" approach.

### 1. Base Reference Selection
After generating the first panel (or a dedicated character design panel), the resulting image is designated as the `base_ref`.

### 2. Multi-Image Composition
When generating subsequent panels:
- The `base_ref` image is passed as an input (`-i` flag in CLI or `character_refs` in JSON).
- The prompt describes the new scene/action while referencing the character in the base image.
- Gemini uses the visual context from the base image to keep the character's appearance consistent.

## Implementation Details

The `internal/image/nanobanana.go` client handles the Base64 encoding and transmission of reference images to the API.

### Configuration (`~/.shand/config.yaml`)

```yaml
image:
  provider: nanobanana
  api_key: "YOUR_GEMINI_API_KEY"
  character_refs_dir: "~/.shand/character-refs"
```

## Batch Processing

For an 15-panel episode, StagentHand uses goroutines to process image generation concurrently, respecting API rate limits defined in the configuration.
