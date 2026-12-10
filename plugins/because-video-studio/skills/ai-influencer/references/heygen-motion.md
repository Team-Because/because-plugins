# HeyGen Avatar V motion: how it works and how to prompt it

Sources: HeyGen help pages "Fine-Tune Avatar Gestures and Movements with Custom Motion Prompts (Avatar IV & V)"
and "How to get the best results with Avatar V" (read 2026-10-30). **official**.

## How it works

- Avatar V learns gestures, expressions and mannerisms from the avatar's 15-second **motion recording**: HeyGen's
  most important input. "The energy you put in is the energy you get out." Record more expressive than feels
  natural; vary tone; use hands; direct eye contact.
- The photo defines identity. Use a close-up or half-body shot with a large visible face; subtle expression; no
  face-covering accessories. Small faces degrade lip sync.
- If the avatar has several looks with different recordings, choose the motion reference in Advanced Settings:
  high-energy recording gives dynamic output, calm gives subtle. Match the reference angle to the photo angle.
- **Set Motion Style** has Expression, Gesture and Gaze preset tabs. Use presets alone or add custom text.
  Expression presets seen: Calm, Confident, Enthusiastic, Serious, Sincere, Smile, Warm.
- Avatar IV is free-text prompts only; Avatar V adds the presets. Motion renders per scene from the script.
- Priority between audio, source recording and prompt is **not stated** on the pages we read. We earlier
  claimed prompts rank lowest; treat that as unverified, but the source recording is clearly the main lever.

## Prompt rules

- Structure: body part + action + emotion or intensity. "Right arm raises in a wave, enthusiastic and friendly."
- One body gesture per prompt, optionally with one facial expression. "X, then Y" is fine under two clauses.
- No timing or seconds. No camera moves, scene or location changes, props or object actions, standing or
  walking, background or lighting changes.
- Custom motion lasts at most 10 seconds per scene, then loops or holds. For longer scenes use default motion
  and add short custom gestures for highlights.
- Small wording changes can change the result. Simplify when it misses. Each re-render costs credits.
- Hands leaving and re-entering the frame can duplicate or distort (observed in HeyGen help; apply caution).
- "More expressive motion" toggle: keep ON; if the mouth opens too wide, try OFF. HeyGen's pages didn't
  document that fix; it is **unverified**.

## Vocabulary

- Expression: calm, enthusiastic, serious, warm, confident, sincere, sad, intense
- Hand gestures: wave, point, thumbs up, hand on heart, peace sign, crossed arms, OK sign, namaste, open arms,
  fist pump, salute, clapping, shrug
- Posture: lean in, grounded, warm and open, composed
- Gaze: look at camera, look away, look off-camera
- Stillness: no hand gestures, hands still, barely move, less expressive

## Prompt templates

Hands free:
- Hook: `Right hand opens palm-up, then leans in slightly toward the camera, enthusiastic and friendly.`
- Question: `Small palm-down hand beat, then eyebrows lift with a small nod, curious.`
- Explanation: `Counts with small alternating hand beats while tilting head slightly, warm and engaged.`
- Shrug: `Small shrug with raised hands, then a light smile.`
- Reveal: `Opens arms briefly, then leans in toward the camera, excited.`
- CTA: `Leans in with a small point toward the camera, then smiles.`

One hand holding a prop (head and face only):
- `Head tilts slightly with a quick nod and eyebrows lift, enthusiastic and friendly.`
- `Small head tilt to the side, then eyebrows lift on a question, curious.`
- `Subtle nods with slight shoulder movement, warm and engaged.`
- `Slight head shake with a small shrug of the shoulders, then a light smile.`
- `Leans in slightly toward the camera with a bright smile, excited.`
- `Confident nod with a warm smile, leans in slightly.`
- Fallback if the prop hand drifts: add `Body stays still, only head and face move.`

Whole video as one scene: leave the box empty and rely on expressive audio + an Expression preset, or use
`Hands gesture naturally while speaking, head tilts slightly, enthusiastic and friendly.` (hands free) or
`Natural head nods and small tilts while speaking, eyebrows expressive, warm and enthusiastic.` (prop hand).

## Not yet tested by us

None of these prompts has been run on our avatars. Preview each scene before final render.
