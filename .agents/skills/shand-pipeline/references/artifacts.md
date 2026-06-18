# Shand Pipeline Artifacts

Each run manifest should record enough information to resume, audit, and avoid
provider ambiguity.

Required fields:

- `pipeline`: static, i2v, or xai-native.
- `provider`: default `xai-oauth` unless explicitly overridden.
- `auth`: oauth, api-key, local, or another explicit auth mode.
- `capability`: image, vision-audit, tts, i2v, native-video, or llm.
- `model`: exact model identifier when known.
- `request_id`: provider request id for paid or remote model calls.
- `status`: planned, running, done, skipped, or error.
- `artifacts`: generated stills, audio, subtitles, HyperFrames project, review
  MP4, final MP4, and validation reports.

If a provider does not return request ids, record that limitation explicitly.
