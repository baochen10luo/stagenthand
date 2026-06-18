---
name: shand-video-core
description: Shared Shand video production rules for narration, subtitles, voice, BGM, manifests, HyperFrames drafts, FFmpeg muxing, and ffprobe validation. Use with static, I2V, or provider-specific video skills.
---

# Shand Video Core

Use this skill with any Shand video workflow. It owns shared media contracts,
not provider-specific generation or workflow routing.

## Source Of Truth

Treat `narration.txt` as canonical. Generate voice and subtitles from the same
cue text. Use `script.tsv` as the timing map with `start`, `end`, `image` or
`video`, `subtitle`, and `narration`. Generate `subtitles.ass` from
`script.tsv`; do not maintain separate summary subtitles.

Read [references/subtitles.md](references/subtitles.md) before editing cue
boundaries, Chinese subtitle wrapping, or voice/subtitle timing.

## Audio

Choose one voice per story and record it in `voice_selection.json`. Choose BGM
per story tone, record music provenance, and keep the actual voice/BGM mix in
the HyperFrames preview draft. Voice and subtitles must remain aligned after
any text edit.

Read [references/audio.md](references/audio.md) before changing voice, BGM,
tail holds, or fade behavior.

## Rendering Boundary

HyperFrames owns the draft timeline and Studio preview. FFmpeg owns muxing,
audio stripping when needed, final packaging, and preview/review encodes.
ffprobe owns validation.

Do not render the final MP4 before preview approval when the workflow includes
human review.

## Validation

Before final delivery, validate dimensions, fps, duration, streams, subtitle
presence, audio mix, manifest fields, and readable MP4 metadata.

Read [references/validation.md](references/validation.md) for the checklist.
