# Audio Contract

Use one stable voice per story. If voice selection is random, pick the voice at
TTS production time, write `voice_selection.json`, and reuse that story's choice
for render-only revisions. For random story voices, record
`selection_mode: random-sticky`, the candidate voice ids, the random seed, the
selected voice id, script language, TTS request language, codec, provider, auth,
capability, and status.

For Traditional Chinese narration synthesized through xAI OAuth TTS, keep the
script text in Traditional Chinese (`zh-Hant`) and request Mandarin-compatible
Chinese with `language: zh` unless the user explicitly asks for another
supported language code. Do not send unsupported locale-style codes such as
`cmn-CN` or `zh-TW` to xAI TTS.

Choose BGM per story tone instead of reusing the same track for every story.
Record track source, license, title, artist, and reason in production notes.
For voiced story videos, start BGM around 0.25-0.32 under a normalized xAI
voice track, then adjust by listening to the HyperFrames preview. Values around
0.15 are usually too quiet for final MemoryArk-style outputs unless the track is
already dense or loud.

For endings, do not fade narration while it is speaking. Let the final line
finish, then leave a short BGM-only tail when the profile allows a fade. For
loop-friendly MemoryArk outputs, avoid final BGM fade when the ending card
should cut back to the opening frame.

Ensure BGM covers the full rendered duration. If the rendered video is longer
than the selected track, loop the music instead of letting the ending go silent.
Record loop behavior in render inputs when the workflow produces metadata.

When concatenating TTS segments, keep cue timings derived from the actual
segment durations. If a workflow wants pauses between cues, insert matching
silence into the narration track; do not only add pause seconds to
`script.tsv`, subtitles, or scene durations.

For MemoryArk pronunciation audit, run cue-by-cue STT before final approval.
Groq Whisper is acceptable when `GROQ_API_KEY` is available in local secret
storage; never print or write the token. Use `whisper-large-v3-turbo` with
`language=zh`, normalize Simplified/Traditional text before comparing, and
ignore same-pronunciation glyph differences such as `祢/你`, `祂/他`, `姊/姐`,
`桿/杆`, and contextually unambiguous words such as `時鐘/十鐘`. Do not count
provider 429/rate-limit responses as pronunciation
failures; Groq on-demand may be limited to about 20 requests per minute, so
throttle or retry failed cue requests.

When only a few cues fail after I2V timing is approved, re-synthesize only those
cues with the story's locked voice and language. Replace the matching windows in
the narration track and pad shorter takes with trailing silence; do not shift the
approved video or subtitle timeline. Re-run STT on each replacement candidate
and on the same cue window extracted from the final BGM mix.

If I2V or native video clips include provider-generated audio, strip it before
timeline assembly unless the user explicitly asks to keep it.
