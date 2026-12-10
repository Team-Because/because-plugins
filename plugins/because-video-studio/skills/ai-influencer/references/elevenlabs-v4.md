# ElevenLabs v4 voiceover prompting (eleven_v4)

From the ElevenLabs connector's model guide plus our iterations. **official** unless marked.

## Rules

- The prompt IS the text to speak. Put free-form audio tags in square brackets right before the words they
  affect: `[hyped]`, `[casual]`, `[excited]`, `[curious]`, `[sighs]`, `[speaking fast]`, `[short pause]`.
- A tag holds until the next tag. Re-tag each sentence to change delivery.
- Use plain words without hyphens inside tags.
- Pauses: `[short pause]`, `[pause]`, `…`, em-dash. Every pause slows the read; use few for fast influencer style.
- Emphasis with CAPS works for Latin words only (not Devanagari).
- v4 has no speed setting. Pace comes from tags, punctuation and sentence length. `[speaking fast]` is free-form
  and its effect is **unverified**: ask the user to listen.
- Accent: `[strong X accent]` exists; use sparingly and check by ear.
- Numbers: digits are kept as written, so spell them as English words if you want an English read.
- Hindi in Devanagari, English in Latin (user instruction, fixed the pronunciation problems).
- Cost seen: about 993 credits per full 40-50 s take in this account (check before batching).
- You cannot hear takes. Generate 2-3 variants, let the user pick, then export MP3 from the ElevenLabs flow
  (the connector can't download audio).
- Voice Changer can keep timing within 0-10 ms if you need to re-voice a take (from studio LEARNING).

## Tag recipes by function

| Function | Tags | Notes |
|---|---|---|
| Hook | `[hyped] [speaking fast]` | brightest, quickest |
| Casual explanation | `[casual] [speaking fast]` | steady |
| List / benefits | `[casual] [excited] [speaking fast]` | brisk, small breaths |
| Rhetorical question | `[curious]` | place right before the question |
| Pain / complaint | `[curious] [speaking fast]` then `[sighs]` before the dry line | incredulous rise then drawl |
| Reveal | `[hyped] [speaking fast]` | name stays clear |
| Facts / dates | `[excited] [speaking fast]` | slow slightly by punctuation if needed |

## Process

1. Draft per paragraph with a tag set matching the function.
2. Generate 2-3 whole-script variants with the chosen voice ID (not per line, so energy flows).
3. User listens and picks. Record the choice.
4. Export MP3. Optionally measure pace, pauses and pitch range against `speech-audio.md`.
5. Split by paragraph with ffmpeg if the video tool has a 10 s scene limit.
