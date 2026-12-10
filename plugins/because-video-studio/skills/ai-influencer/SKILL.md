---
name: ai-influencer
description: Make a realistic UGC-style AI influencer talking video for a Team Because client, especially in Hindi or Hinglish for India - a persona with a fixed look and voice who speaks to camera like a real creator. Use whenever someone asks for an AI influencer, AI persona, virtual creator, AI avatar reel, talking-head reel with a made-up presenter, a Hinglish voiceover for a character, or wants a character's voice, script, body movement or HeyGen motion prompts planned and checked, even if they never say "influencer". Not for a HeyGen presenter built from a B1 Pages brief (that is avatar-reel) and not for a real person's footage (that is edit).
---

# AI influencer · realistic UGC talking videos

One persona, one voice, a script that sounds spoken, a body that acts, and a video that does not look generated. This skill
is the playbook: how real creators speak and move, how to write and tag the script, how to prompt the voice and the
avatar, and how to check the result before it goes out.

Evidence labels used in the references: **measured** (we measured it), **observed** (seen in frames, by eye), **official**
(vendor docs), **tested** (we ran it and checked the result), **unverified** (a claim not yet checked by us). No video
route has been fully tested end to end yet; say so when you report.

## Find the studio
Read `~/.because-video-studio/config.json` (Windows: `%USERPROFILE%\.because-video-studio\config.json`) for `workspace`.
Work from the workspace. Keep each client's persona in `clients/<client>/influencer/<persona>.md`: the canonical image
path, the ElevenLabs voice id and name, the HeyGen avatar id, the prop, the tone, and the script style. Read it first when
it exists; write it once the person has chosen a look and a voice, so the next video does not start from zero. Client facts
(names, products, offers, dates) come only from `clients/<client>/` and the person's message, never from this skill.

## The one idea
A default avatar only animates the mouth. A real talker runs six layers at once: speech rhythm, gaze, head and posture,
face, hands and props, energy arc. Realism comes from acting and imperfection, not resolution. So design the performance
first (voice and body per beat), then pick the tool that can follow it.

## Workflow
1. **Persona and image.** One canonical vertical image in a phone-selfie look: real skin texture, natural daylight, a
   believable room, a prop in one hand if you want an easy fidget. Keep it unretouched. To build a new person, follow
   `references/realistic-avatar.md`: interview first, show the final prompt, generate only when the person replies
   "Generate". Or use the person's own picture. `references/video-routes.md` covers what each tool does with the image.
2. **Script in spoken Hinglish.** Short sentences, English nouns where people use them, Hindi in Devanagari and English in
   Latin, numbers spelled as English words. Rules in `references/speech-audio.md`. Only facts the client files or the
   person gave; never invent prices, dates, offers or claims.
3. **Voice.** ElevenLabs v4 with audio tags, voice picked by ear (you cannot hear audio; the person chooses between
   samples). Rules in `references/elevenlabs-v4.md`. Export MP3 for the video step.
4. **Direct the body.** A beat-by-beat table: function of the line -> gaze, head, face, hands. Lookup in
   `references/movement.md`.
5. **Video.** Pick a route (HeyGen Avatar V or an audio-driven model) in `references/video-routes.md`. HeyGen motion
   prompts: `references/heygen-motion.md`.
6. **Re-roll and QA.** 3-5 takes per clip; run the checklist in `references/qa-and-compliance.md`.
7. **Edit.** Cut at natural pauses, add captions in the editor (the edit skill; never rely on the video model to render
   text), light handheld drift or punch-ins at emphasis, room tone.
8. **Label.** Disclose the video as AI (India: MeitY rules, ASCI, platform labels). Never strip labels or metadata.

## Rules that save time
- Paid calls ask first. ElevenLabs, HeyGen, Higgsfield and any audio-driven model: name the price, wait for a clear yes, and
  ask again before a retry that may cost again. Never print or save API keys.
- You cannot hear audio. Measure what you can (pace, pauses, pitch range) and ask the person to listen.
- Prompts are the weakest lever on HeyGen; the audio and the avatar's source recording matter more.
- Keep the video prompt free of spoken text and of any request for on-screen text; add captions later.
- Hands holding a prop must stay still in generated video; move head, face and shoulders instead.
- No voice cloning without documented consent. No unlabelled synthetic presenter. Never make a persona that copies a real
  person's face or voice.
- Hand over files only. Do not post, schedule or send the video to anyone.

## Reference files (load as needed)

| File | Contents |
|---|---|
| `references/realistic-avatar.md` | Interview, prompt template and "Generate" gate for the canonical unretouched photo |
| `references/movement.md` | Six-layer movement model, function-to-body lookup, cross-reel findings, prop strategy |
| `references/speech-audio.md` | Measured pace, pause and pitch benchmarks, influencer speech traits, Hinglish script rules |
| `references/elevenlabs-v4.md` | How to prompt ElevenLabs v4 (tags, pauses, numbers, Hindi and English split) |
| `references/heygen-motion.md` | HeyGen Avatar V motion: how it works, rules, vocabulary, prompt templates |
| `references/video-routes.md` | Tools, prices, what is tested and what is not |
| `references/qa-and-compliance.md` | QA checklist and India labelling rules |
