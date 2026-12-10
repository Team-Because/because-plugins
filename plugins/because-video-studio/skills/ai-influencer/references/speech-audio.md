# How influencers speak: measured benchmarks and script rules

## What was measured (audio of five reels, **measured, not heard**)

Method: browser WebAudio at 2x with pitch preserved, silent routing, 20 ms frames of loudness, voicing and pitch
(autocorrelation, ~12 kHz). Phrase = voiced stretch merged across gaps under 0.25 s. We cannot hear audio, so
tone, emotion and word-level speed are NOT measured (no transcript, so no words per second). Absolute pitch is
approximate (+/-10 %); semitone ranges and contour direction are more reliable than Hz. Reels are compressed
(loudness range 10-25 dB). Syllable-rate counting failed and was dropped.

| Reel | Speech share | Mean phrase | Mean pause | Pauses >= 0.6 s | Longest pause | Mean in-phrase pitch range | Phrase ends falls / flat / rises |
|---|---|---|---|---|---|---|---|
| R1 monsoon.dey | 88 % | 3.0 s | 0.42 s | 6 | 0.76 s | 7.1 st | 19 / 0 / 0 |
| R2 swati_dwivedi25 | 77 % | 2.4 s | 0.71 s | 5 | 2.6 s | 7.0 st | 9 / 4 / 2 |
| R3 sharadratri | 92 %* | 4.5 s* | 0.42 s | 3 | 0.96 s | 6.8 st | 11 / 4 / 3 |
| R4 shrutichaturvedii | 82 % | 2.25 s | 0.49 s | 11 | 1.84 s | 5.6 st | 21 / 15 / 8 |
| R5 improv challenge | 80 % | 2.1 s | 0.50 s | 7 | 1.4 s | 7.3 st | 21 / 5 / 3 |

*R3 includes b-roll audio. R4's car section (after ~61 s) corrupts pitch; its first 60 s show 4-5 st.

Holds across all five (use as direction):
1. A phrase is 2-3 s with a 0.4-0.5 s gap; a 0.6 s+ pause about 5-6 times per minute.
2. Pitch moves about 6-7 semitones inside a phrase: not flat, not sing-song.
3. Most phrases end falling (60-100 %); rising ends are rare (5-15 %), so a rise is a deliberate "question" beat.
4. Speech share 77-88 %: near-continuous with short breaths; longest gaps are thinking beats.
5. No prominent music bed detected in any of the five (a quiet bed cannot be ruled out).
6. Tightly edited reels (R1) remove almost every pause (longest 0.5 s); improvised ones keep many.

Not measured: words/second, emotion, stress placement, voice texture. Ask the user to listen.

## What the user told us about "influencer" delivery (preference, not measurement)

- Influencers talk faster than a default read. A first set of ElevenLabs takes with many pause tags sounded
  too slow; adding `[speaking fast]` and removing most pauses fixed the direction.
- "Extremely influencer" = hyped hook, casual middle, excited list, a mock-tired aside, upbeat close.

## Hinglish script rules (learned by iteration)

- Write how people talk: short sentences, English nouns where Indians use them (school, doubts, compare, fit).
- **Hindi words in Devanagari, English words in Latin script.** This kept pronunciation from breaking.
- **Spell numbers as English words** when you want them read in English: "K twelve", "Level four",
  "fifth और sixth December". ElevenLabs v4 keeps digits as written and may read them in Hindi.
- Not "Too Hindi": keep it Hinglish. Avoid formal Hindi ("tareekh", "sampark") when people say "dates", "contact".
- CTA: maximum 7 words, simple. Don't ask people to "save" a date reel; nobody saves for dates. "Share with
  someone who needs it" works as a generic closer.
- Every sentence should have one stressed word and a clear function (hook, reason, list, question, pain,
  reveal, facts, CTA). That function drives both the voice tag and the body gesture.
- Cut anything the user said is not needed (e.g. venue lines, extra CTAs). Do not add them back.

## Section pacing (direction, not measured)

Hook fastest and brightest; explanation steadier and slightly lower pitch; pain beat has an incredulous rise
then a dry drawl; reveal brighter and clearer on the name; list brisk with small breaths; dates slower and
clear; CTA upward and short.
