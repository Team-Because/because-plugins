---
name: ai-influencer
description: Create a realistic AI character (avatar, AI influencer, virtual presenter, persona) and make talking videos with it, start to finish - from a reference photo or reel, through the character's look, approval and character sheet, to background and outfit, a matching voice, HeyGen video in several shots, edit and AI label. Especially Hindi or Hinglish for India. Use whenever someone asks for an AI influencer, AI persona, realistic avatar, AI person photo, virtual creator, avatar reel, talking-head reel with a made-up presenter, "make a character", "make another video with her", a Hinglish voiceover for a character, or a reel "like this one" with their own character, even if they never say "influencer". Not for a HeyGen presenter built from a B1 Pages brief (that is avatar-reel) and not for a real person's footage (that is edit).
---

# AI influencer · from character to finished video

A helper for making avatar videos that look and sound like a real person. It is a guide, not a checklist: suggest, ask,
and let the person skip, reorder or bring their own material. Anyone can use any part of it. Fixed points are only these:
nothing is generated until the person says go; paid calls name the price first; the video is labelled as AI.

Evidence labels in the references: **measured**, **observed** (seen by eye), **official** (vendor docs), **tested**,
**unverified**. No video route has been run end to end by us yet; say so when you report.

## Find the studio
Read `~/.because-video-studio/config.json` (Windows: `%USERPROFILE%\.because-video-studio\config.json`) for `workspace`.
Keep each character in `clients/<client>/influencer/<persona>.md`: approved image and character sheet, signature feature,
voice, prop, tone, and a log of videos made. Read it first when it exists. Client facts (names, products, offers, dates)
come only from `clients/<client>/` and the person's message, never from this skill.

## Which path?
Ask once, plainly: **new character, existing character, or "make it like this reel"?**
- **New character**: Part A, then Part B.
- **Existing character**: skip to Part B. Only background, outfit, script and voice are needed.
- **Reference reel**: see `references/multi-shot-and-reference-reels.md`; read the reel, then Part A or B as needed.

## Part A · Create the character (once)
1. **Reference** (optional): the person uploads any image(s) and says what each is for: look and light, face (only with
   consent or a made-up person), outfit, hair, background. Read the light and mood from it.
2. **Questions**: gender, age, profession, region, outfit, hair, background, framing, expression, anything special.
3. **Realism ideas**: you suggest, they choose. A signature feature (dimples, a mole, a small scar), skin that is not
   perfect, hair that is not perfect, lived-in clothes, a real light. List and wording in `references/character-creation.md`.
4. **Avatar draft**: show the filled prompt, generate only on "Generate", show the result, ask to approve or change.
5. **Character sheet**: after approval, make angles, expressions and close-ups so the face stays the same in every shot.
   Approve it.
6. **Save** the persona file.

## Part B · Make a video (every time)
1. **Scene**: background (upload or describe) and outfit (reference or description), plus prop and aspect ratio. Build the
   scene still and get a yes. `references/scene-setup.md`.
2. **Script** in spoken Hinglish: short sentences, English nouns where people use them, Hindi in Devanagari and English in
   Latin, numbers spelled as said. Only facts from the client files or the person; never invent prices, dates or claims.
   `references/speech-audio.md`.
3. **Voice**: you suggest voices that fit the avatar (age, region, energy, profession); the person picks by ear. HeyGen
   voices first for easy lip sync, ElevenLabs when expression matters most. Add a short delivery style line.
   `references/voice-and-delivery.md`, `references/elevenlabs-v4.md`.
4. **Shots**: write a shot list (angles, framing, motion per beat), show it, get a yes. `references/movement.md`,
   `references/multi-shot-and-reference-reels.md`.
5. **Generate** each shot with the chosen route (HeyGen Avatar V or an audio-driven model), same voice throughout. Name the
   total price first. `references/video-routes.md`, `references/heygen-motion.md`.
6. **Re-roll and QA**: 3-5 takes per tricky clip, then the checklist in `references/qa-and-compliance.md`.
7. **Edit**: join clips at natural pauses, captions in the editor (never rely on the video model for text), light punch-ins,
   room tone, music under the voice. Use the edit skill.
8. **Label** the video as AI (India: MeitY rules, ASCI, platform labels). Never strip labels or metadata.
9. **Update the persona file** with what worked.

## The one idea
A default avatar only animates the mouth. A real talker runs six layers at once: speech rhythm, gaze, head and posture,
face, hands and props, energy arc. Realism comes from acting and imperfection, not resolution. Design the performance
first (voice and body per beat), then pick the tool that can follow it.

## Rules that save time
- Paid calls ask first: ElevenLabs, HeyGen, Higgsfield, KIE or any audio-driven model. Name the price, wait for a clear
  yes, ask again before a retry that may cost again. Never print or save API keys.
- You cannot hear audio. Measure what you can and ask the person to listen.
- The photo and the motion recording matter more than the prompt on HeyGen.
- Keep video prompts free of spoken text and on-screen text; add captions later.
- Hands holding a prop stay still in generated video; move head, face and shoulders instead.
- Change one thing at a time when fixing the avatar, so the face does not drift.
- No voice cloning without documented consent. No unlabelled synthetic presenter. Never copy a real person's face or voice.
- Hand over files only. Do not post, schedule or send the video to anyone.
- If something useful is missing from this guide, say so and offer to add it.

## Reference files (load as needed)

| File | Contents |
|---|---|
| `references/character-creation.md` | Reference reading, questions, realism ideas, prompt template, approval, character sheet, persona file |
| `references/scene-setup.md` | Background and outfit for each new video, scene still |
| `references/voice-and-delivery.md` | Suggesting a voice from the avatar, delivery style prompts |
| `references/multi-shot-and-reference-reels.md` | Shot list, several angles, reference-reel mode, reuse |
| `references/movement.md` | Six-layer movement model, function-to-body lookup, prop strategy |
| `references/speech-audio.md` | Pace, pause and pitch benchmarks, Hinglish script rules |
| `references/elevenlabs-v4.md` | Prompting ElevenLabs v4 (tags, pauses, numbers) |
| `references/heygen-motion.md` | HeyGen Avatar V motion: rules, vocabulary, templates |
| `references/video-routes.md` | Tools, prices, what is tested and what is not |
| `references/qa-and-compliance.md` | QA checklist and India labelling rules |
