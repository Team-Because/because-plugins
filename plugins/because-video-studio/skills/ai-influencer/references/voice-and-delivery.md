# Voice and delivery: pick a voice, prompt how she speaks

Voice is chosen by ear. You cannot hear audio, so shortlist and let the person decide. The voice should sound like the
person in the picture: age, region, energy and profession.

## Suggest a voice from the avatar
Read the approved character and turn it into a brief, then shortlist 3-5 voices that fit.
| From the avatar | Look for in a voice |
|---|---|
| Age (early 20s, 30s, 50s) | Matching age range, lighter or warmer tone |
| Region and language | Native Hindi, Hinglish or Gujarati-accented English as needed; test with the real script |
| Profession (teacher, salesperson, host) | Teacher: clear, patient. Sales: upbeat, quick. Host: warm, bright |
| Energy of the character | Calm, bubbly, confident, soft |
| Gender presentation | Match the character |
Say why each voice was suggested, and ask the person to listen to a short sample of the real first line.

Where voices come from, in the person's order of preference:
- **HeyGen voices**: list voices for the language and gender, and preview them in HeyGen. The voice and the avatar are
  built to work together, so lip sync is easiest here. Language and gender filters help; auditioning is by ear.
- **ElevenLabs** (see `elevenlabs-v4.md`): more expressive, with audio tags. Export MP3 and use it as the audio for the
  video step. Better when delivery matters most.
- **A designed voice** from a text description of the character, when nothing in the library fits.
- Never clone a voice without documented consent.
Save the chosen voice name and id in the persona file.

## Prompt how she speaks
Delivery is set by the script and by a short style line, not by hoping for the best.
- **Style line** (one sentence): who is talking and how. "Warm, quick, friendly Hinglish, like a young teacher telling a
  parent something exciting."
- **Pace and pauses**: short sentences; a comma or ellipsis for a breath; a new line for a longer pause. Benchmarks in
  `speech-audio.md`.
- **Emphasis**: stress one word per sentence at most; mark it with capitals or the tool's emphasis tag.
- **Emotion by beat**: hook (curious, quick), middle (warm, steady), ask (clear, slightly slower), sign-off (smile).
- **Numbers and names**: spell them as they are said; add pronunciation help for brand and place names.
- **Hindi in Devanagari, English in Latin** inside the same script so the voice switches cleanly.
- Test the first 10 seconds before the whole script; re-rolls cost credits.

## Matching the body
Motion prompts for HeyGen are in `heygen-motion.md`; per-beat gaze, head and hand lookups are in `movement.md`. Write the
voice style line and the motion prompts together so energy matches.
