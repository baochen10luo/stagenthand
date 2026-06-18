# Audio Contract

Use one stable voice per story. If voice selection is random, write
`voice_selection.json` and reuse it for render-only revisions.

Choose BGM per story tone instead of reusing the same track for every story.
Record track source, license, title, artist, and reason in production notes.

For endings, do not fade narration while it is speaking. Let the final line
finish, then leave a short BGM-only tail when the profile allows a fade. For
loop-friendly MemoryArk outputs, avoid final BGM fade when the ending card
should cut back to the opening frame.

If I2V or native video clips include provider-generated audio, strip it before
timeline assembly unless the user explicitly asks to keep it.
