# Video routes: tools, prices, status

Status: **no route has been run end to end by us yet**. Prices are from the KIE and fal catalogues on
2026-10-28/29; re-check before quoting. Hindi lip-sync quality is unverified for every route.

## Route A: HeyGen Avatar V
Upload the image/avatar and the exported MP3, set motion per scene (see `heygen-motion.md`). Scenes up to 10 s
of custom motion. Best when the avatar's motion recording is expressive. Credits are spent per render.

## Route B: audio-driven models on KIE (needs a KIE account; check the credit balance and price before running)
Inputs: portrait image + MP3. Estimated cost for an 11 s clip:

| Model | Rate | ~11 s |
|---|---|---|
| InfiniTalk 480p | $0.015/s | $0.17 |
| InfiniTalk 720p | $0.06/s | $0.66 |
| Kling AI Avatar Standard 720p | $0.04/s | $0.44 |
| Kling AI Avatar Pro 1080p | $0.08/s | $0.88 |
| Seedance 2 mini 720p (reference_audio_urls, generate_audio) | $0.041/s | $0.45 |
| Seedance 2 fast 720p | $0.124/s | $1.36 |
| Seedance 2 720p (no video input) | $0.205/s | |
| Wan 2.2 speech-to-video turbo 720p | $0.12/s | $1.32 |
| OmniHuman 1.5 | $0.135/s | $1.49 |

Suggested comparison test: Kling Avatar Standard + InfiniTalk 720p + OmniHuman 1.5 + Seedance 2 mini ~ $3.04
(cheapest two ~ $0.61). Quote the cost and get a yes before spending (studio rule).

## Route C: fal (MCP connected; FAL_KEY in `.env` was empty at last check)
VEED Fabric ~ $0.08/s, LTX 2.3 audio-to-video ~ $0.10/s, Wan 2.2 S2V ~ $0.20/s, sync-lipsync v2 ~ $3/min.
Wan speech-to-video is 16 fps native and is a poor fit for dialogue sync (practitioner reports).

## Lessons from the studio (LEARNING.md) and research
- Seedance 2.0 with audio references beat paste-on lip-sync, but it may laugh or ignore audio timing. Prompt:
  "gentle smile, not laughing, mouth opens only as the words need", standard pace not fast.
- Gemini Omni had the sharpest, most native Indian accent for native speech; Kling spoke Hinglish with a foreign
  accent. For those models write dialogue in quotes with Hindi in Devanagari.
- Do not assume any model speaks Hindi well because it lists many languages. Test with a native speaker.
- Image-to-video beats text-to-video for talking shots. Run near 1080p where possible. Re-roll 3-5 takes.
- Chain clips of 8-15 s and expect continuity breaks (sleeves, background, mic side); QA each clip.
- Upscale from a PNG sequence, not a muxed mp4. Avoid very low step counts and speed LoRAs for dialogue.
- Motion transfer from a real performer was rejected by the user as too much human effort.

## Grok subtitle problem
Grok video started adding on-screen text/subtitles. Creator fixes reported for other models (e.g. Veo): put the
dialogue first, use a colon not quotes, add one short "no text on screen" line, keep dialogue short, avoid
apostrophes. **Unverified for Grok**; A/B test and report. Safest: keep spoken text out of the prompt when the
route takes audio, and add captions in an editor.

## Video prompt skeleton (audio-driven routes)
Subject and wardrobe lock; room and light lock; skin texture preserved; camera static phone-selfie at eye level;
gestures keyed to function (not to literal words); no on-screen text, captions or logos; no spoken text in the
prompt; hands: one occupied hand stays still; mouth opens only as the audio needs.

## Product handling
Weakest area in the research: label drift, shape and weight. Prefer a static camera, explicit physics, a clean
product photo, or a real-footage route with a character swap. Untested by us.
