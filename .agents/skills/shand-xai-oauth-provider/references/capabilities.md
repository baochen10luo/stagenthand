# xAI OAuth Capability Mapping

Map workflow needs to provider commands or adapters explicitly.

- Auth: use Hermes OAuth token file from `xai_oauth.token_path`; do not use API
  keys in Shand workflows.
- Model matrix:
  - General planning, review, and structured text: `grok-4.3`.
  - Coding-only tasks: `grok-build-0.1` when explicitly requested.
  - Image generation/edit/redraw: `grok-imagine-image-quality`.
  - I2V and video generation: default remains `grok-imagine-video`; test
    `grok-imagine-video-1.5` per run before making it the workflow default.
- Voice, TTS, and STT: use the xAI Voice API surfaces through OAuth. REST STT
  uses `POST /v1/stt`, not the OpenAI-style `/v1/audio/transcriptions` path.
- Image generation: use Grok image generation via xAI OAuth.
- Image editing: use Grok image edit with no more than the supported number of
  reference inputs.
- Vision audit: send story context and generated assets to xAI vision-capable
  models through OAuth.
- TTS: synthesize one story voice or one cue batch according to the workflow.
  Built-in voice IDs include `carina`, `zagan`, `helix`, `orion`, `luna`,
  `iris`, `altair`, `zenith`, `perseus`, `helios`, `lux`, `kepler`, `rigel`,
  `cosmo`, `celeste`, `ursa`, `sirius`, `lumen`, `castor`, `naksh`, `atlas`,
  `ara`, `eve`, `leo`, `rex`, and `sal`; custom `voice_id` values can be
  passed explicitly.
  Supported TTS language codes include `auto`, `en`, `zh`, `ja`, `ko`, `fr`,
  `de`, `hi`, `id`, `it`, `pt-BR`, `pt-PT`, `ru`, `es-MX`, `es-ES`, `tr`,
  `vi`, `bn`, `ar-EG`, `ar-SA`, and `ar-AE`.
  Supported output codecs include `mp3`, `wav`, `pcm`, `mulaw`, and `alaw`.
  Speech tags, speed, streaming latency optimization, text normalization, and
  character timestamps exist provider-side; only add Shand CLI flags when a
  production workflow actually needs them.
  For cue-by-cue TTS, pick exactly one `voice_id` and one explicit language code
  for the whole story, then record them in the manifest. Do not prepend natural
  language voice instructions to `text`, because they may be spoken aloud. Use
  supported speech tags such as `<soft>...</soft>` as the short voice direction
  when the story needs a steadier delivery.
- I2V: generate from approved first frames; do not redesign the scene.
- Video extension exists provider-side and is the preferred future route when a
  shot must continue naturally from a tail frame. Until that path is wired,
  assembly may stretch or hold approved clips to match locked TTS timing.
- Native video: generate provider video shots and record request metadata.

Provider failures should surface as provider failures. Do not switch to local
models, browser automation, Remotion, or another backend unless the user
explicitly changes provider or workflow.
