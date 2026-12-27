# Making the presenter look and sound like a real person

The brief says what to make; this file says how. Read it before the script, the photo, the voice or the motion prompt.
Source: the team's own avatar videos (added 24-12-2026). A news page follows `news-style.md` where the two differ: the page's guide decides the hook, the energy and the ending.

**Labels.** Keep them when you quote a rule or add one.
- **PROVEN**: used in a video the owner approved.
- **SEEN ONCE**: used in one render that was not finally approved, or whose approval is unclear.
- **SUGGESTION**: not tested in an approved video.
- **Not known**: do not fill the gap with a guess. Ask.

"Best videos" below are three approved ones: a podcast ad (33 s), a school reel (43 s), a property ad (44 s).

**What looks fake at once:** odd head tilts or hands, a moving background, a changed or plastic face, an English accent or
flat voice, weak lip sync.

**Private IDs.** Look IDs, voice IDs and private links live in the workspace (`clients/<client>/avatar.json`) or in the B1
brief, never in the plugin, a skill file, an eval or a commit. Missing: ask the person. Never invent, guess or reuse another
page's ID.

## 1 · The photo and the engine
- PROVEN: a photo avatar made from one realistic 9:16 still: sharp face, a real place, lit by that place's own light.
- PROVEN: an everyday person, not a model: pores, small marks, loose hairs, real creases in the cloth.
- PROVEN: framed from mid-thigh or below the knee up when hands matter, both hands and elbows in frame, resting naturally.
  HeyGen starts from that pose. SEEN ONCE: chest-up at arm's length for a car selfie.
- PROVEN: exactly the same face in every look. Compare each new still with the approved face at 100% zoom before uploading.
- PROVEN: nobody behind the presenter. HeyGen makes them walk out from behind.
- PROVEN: one outfit per presenter in a reel. SUGGESTION: plain colours, no fine stripes, no text on clothes. The
  page's own logo shirt is the exception when the page asks for it: the real logo file placed on the still, never drawn by an image tool.
- PROVEN: a tiny lapel mic held in the fingers just below the chin, or a podcast mic on a boom arm.
- Reject a still that looks cut out and pasted, whose face light does not match the room, or with too much empty space above
  the head. Signs and logos must be sharp in it; if HeyGen bends them, cover them with the real logo in the edit.

**Engine** (`settings <client> engine=...`)
- PROVEN: `heygen-avatar-6` at 1080p (podcast ad); Avatar IV (school reel, property ad).
- SUGGESTION: try `heygen-avatar-6` first, only when HeyGen lists it for that look. Which one is better on the same photo and
  audio: Not known.
- Avatar IV is what HeyGen's command line and API used when the engine was left out. The HeyGen connector is different
  (its tool description, read 24-12-2026): left out, it renders Avatar 6 Turbo, and it offers no Avatar IV. If the page needs
  Avatar IV, say so and ask; never swap the engine silently.
- Movement too strong: Avatar IV `expressiveness=low` (SEEN ONCE: `medium` gave weird head tilting; PROVEN: left out, which
  means low). Avatar 6 takes `less` instead (SUGGESTION).

## 2 · The voice: a finished file, never HeyGen's own speech
- PROVEN: make the voice in ElevenLabs and give HeyGen the finished MP3. HeyGen's own text-to-speech was rejected for a
  "weird English accent". The plugin does this by default; `voice_route=heygen` is only for a page that asks for it.
- SUGGESTION: 3 or 4 takes. **A person picks by ear**: Claude cannot hear accent or emotion.
- PROVEN: set speed and pauses in ElevenLabs. Never change speed after the render; the lips are locked to it.
- Which voice a page uses, and the Stability of the best videos: Not known. Ask. SUGGESTION: Stability Natural for news and
  podcast, Creative for ads; speed 1.0 to 1.05; set the language to Hindi or Gujarati yourself, not auto.
- PROVEN: energetic and confident, like a creator. Rejected: soft, polite, calm, monotone, robotic.

**Delivery tags** (ElevenLabs v3/v4), PROVEN: one before a phrase, about one per sentence, never two together. `[curious]`
question, `[excited]` reveal, `[enthusiastic]` list, `[confident]` fact, `[impressed]` or `[amazed]` surprise, `[proud]` closing,
`[playful]` tease. Avoid `[warm]`, `[soft]`, `[whispers]`, `[loud]`. `!` gives energy, `।` is calm and firm, `...` is a pause (two at
most). Write tags in the spoken line: the tools leave them out of word counts, captions and the storyboard.

**Spelling for the voice**
| What | Write | Label |
|---|---|---|
| Hindi, Gujarati | their own script | PROVEN |
| English word inside them | same script, by sound: `एडमिशन`, `टीचर्स` | PROVEN |
| Abbreviations | letter by letter: `ए आई` | PROVEN |
| Numbers | words: `दो`, `दस-बारह` | PROVEN |
| Prices, dates | words | SEEN ONCE |
| Names | by sound, then checked by ear | PROVEN |
| Phone numbers | never spoken | PROVEN |

PROVEN: full English lines pull the voice into an English accent; turn them into Hinglish or write them by sound.

## 3 · The script
- Pace, measured: podcast 2.9 words a second, school 2.7, Gujarati property 2.4. Words = (length - 3) x pace: about 73 for a
  30 s Hinglish reel, 65 in Gujarati (SUGGESTION). The approved MP3 is the real length; the count is only a plan.
- PROVEN: the hook is one short question or surprise in the first 3 s. 4 to 14 words a sentence, one idea each. Talk to one
  person: `ना?`, `देखिए`, `और हाँ`, at most one filler every 8 to 10 s. Mix questions, statements and short lists.
- PROVEN: the brand once or twice; addresses and dates on screen, not spoken.
- SEEN ONCE: `हाल ही में`, never `कल`: a reel is watched on any day. Date not confirmed: no time word (SUGGESTION).
- News: only facts in the brief. No invented names, numbers or quotes. Property: never state a price, date, size or approval
  that is not in the brief, and do not sound like the builder's ad.
- Delete what sounds like AI: "In today's fast-paced world", "Not just X, but Y", "game-changer", three adjectives in a row,
  every line ending the same way, newsreader Hindi (`आयोजन किया गया`).

Before and after:
- PROVEN, accent: `Admission तो मिलेगा, पर individual attention?` → `[excited] एडमिशन तो मिलेगा! [curious] पर इंडिविजुअल अटेंशन?`
- SEEN ONCE, newsreader to friend: `एक उद्यमिता मेले का आयोजन किया गया।` → `[playful] अब इमैजिन करो, पिच देने आए हैं दस-बारह साल के बच्चे!`

## 4 · Movement
Written with the heygen-motion skill (`../../heygen-motion/SKILL.md`), from this photo and the chosen audio. The rule that
overrides every older note: **only the presenter moves; the background, signs, furniture and mic stay completely still**
(PROVEN, the owner's correction).

## 5 · Does it look human? Check real frames
One fail on face, hands, voice, lips or background: do not deliver. Cover it with a clip, or ask before rendering again.

**The raw render** (`raw <video>` makes the sheet; also watch the file)
- 0.0 s: the face matches the approved photo; skin has texture.
- 0 to 3 s: head upright, no odd tilt, the mouth opens with the first word.
- Every 2 s: normal fingers, five a hand, mic steady. At 25, 50 and 75%: movement still varied.
- Every name and number: the lips fit. Longest pause: the mouth closes, a blink or breath, no freeze.
- Whole clip: background, signs, plants and mic still; nobody appears. Last 2 s: props have not moved, hands settle.

**The finished reel**
- 0 to 3 s: presenter visible, hook readable without sound.
- Each layout change is smooth, with no caption during the slide. Each caption is spelled right, off the face and the mic.
- Each clip shows what the line says and is not repeated. Last third: lips still in sync (a `प`, `ब` or `म` has closed lips).
- End card: the real logo, no phone number, readable for its full time.
- Loudness -14 to -15 LUFS, peak below -1 dB. The caption has the source credit and the AI line (none when the page keeps AI text off).
- A person has listened: right accent, every name correct, not flat.

## 6 · What went wrong before
| Problem | Cause | Fix |
|---|---|---|
| Weird head tilting | `medium` expressiveness, open-ended prompt | `low`, "a tilt of a few degrees that returns to centre" |
| People appear behind the presenter | the prompt asked for background activity | "The background stays completely still. Nobody appears." |
| Background drifts | no camera lock | lock the camera in the prompt |
| Someone else's face | a new still changed it | compare with the approved face, remake the still |
| English accent | HeyGen voice, or English in Latin letters | ElevenLabs file, English by sound |
| Soft or flat voice | soft tags, calm punctuation | `[confident]`, `[excited]`, `!`, new takes |
| Stiff second half | all gestures written early | early, midway and near the end |
| Warped fingers | fast hands near the face or mic | one slow hand at waist height; cover with a clip |
| Lips drift | presenter cut into pieces, or speed changed | one continuous track, no speed change |
| Middle is boring | long or generic clips | 0.8 to 2.3 s clips, or show the presenter |
| Same person jumps between places | two looks back to back | a clip between them |
