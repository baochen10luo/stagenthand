# xAI OAuth Capability Mapping

Map workflow needs to provider commands or adapters explicitly.

- Image generation: use Grok image generation via xAI OAuth.
- Image editing: use Grok image edit with no more than the supported number of
  reference inputs.
- Vision audit: send story context and generated assets to xAI vision-capable
  models through OAuth.
- TTS: synthesize one story voice or one cue batch according to the workflow.
- I2V: generate from approved first frames; do not redesign the scene.
- Native video: generate provider video shots and record request metadata.

Provider failures should surface as provider failures. Do not switch to local
models, browser automation, Remotion, or another backend unless the user
explicitly changes provider or workflow.
