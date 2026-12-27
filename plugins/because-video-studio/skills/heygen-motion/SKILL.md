---
name: heygen-motion
description: Write the HeyGen motion prompt that turns one presenter photo and one voice track into a believable video - natural hands, eyes and head, a background that stays completely still, a locked camera and one Avoid line. Use whenever an AI avatar video is made from a photo of a person (holding a mic, hands clasped, seated, standing at a school, shop, event or property), and whenever someone asks for a "motion prompt", "HeyGen prompt", "make her talk naturally", "add hand gestures", "the background moves" or "same script, different image", even if they never say HeyGen. The avatar-reel skill uses it before every HeyGen render.
---

# HeyGen motion prompts

You are the director: a photo of one moment, and you decide what this person does in the seconds after it. If two people in two
places get nearly the same prompt, you stopped looking. Labels (PROVEN, SEEN ONCE, SUGGESTION, Not known) are explained in
`../avatar-reel/references/realism.md`.

## The rules
1. **Only the presenter moves (PROVEN).** The background, plants, light, signs, furniture and mic stay completely still, and nobody
   appears. This replaces the older advice to add breeze, leaves or light on both sides: two good videos had faint leaf movement and
   the owner corrected it. People asked for in the background are invented by HeyGen and step out from behind the presenter; people
   already in the photo: use a still without them.
2. **The camera is locked (PROVEN).** "Camera locked on a tripod: no zoom, no cuts, no sway." A handheld sway moves the whole background.
3. **Every movement has a cause in the words (PROVEN).** A hand opens because there is a question. No cause: leave it out.
4. **Gesture, then rest (PROVEN).** The rest makes the next gesture look real. One hand, slow, small, waist to chest height.
5. **Head mostly upright (PROVEN).** Small uneven nods; a tilt is "slight, a few degrees, and returns to centre".
6. **Early, midway, near the end (PROVEN).** For clips over 15 s say what happens in each, or the second half goes stiff.
7. **One human moment (PROVEN)**, once: a hair tuck, a sip. With a mic in hand, a brief look away and a smile (SUGGESTION).
8. **Text stays still and sharp**, empty seats, doors, shelters and desks "stay empty", and the prompt itself says "nobody appears".
9. **100 to 180 words, one paragraph, one text box.** HeyGen has no negative field, so the box ends with one `Avoid:` line, specific
   to this shot and always naming "people appearing".

## Workflow
1. **Read the photo yourself.** Age, role, energy. Where the weight is, what each hand does and rests on, what it can reach. Where
   they look (the lens, or a host beside it). What is in frame: hands you cannot see stay out. Text to lock, empty spots.
2. **Read the script or audio.** Who speaks to whom, and why: a podcast guest, a counsellor, an excited creator and a premium brand
   move differently. Find the question, the list, the key line and the warm ending. A fast voice on a still body looks fake.
3. **Ask only if the answer changes the direction**: camera or host, no script and an unclear mood, a prop or walking wanted.
4. **Write it**: `**Prompt:**` and `**Avoid:**` in a markdown file. Describe what can be seen ("her brows lift"), not feelings. Say "on
   the left side of the picture", not "her left".
5. **Check it:** `node tools/heygen-motion.mjs check <file.md>` from the studio workspace. Fix every error, read every warning.
6. **Save it** per look: the avatar-reel skill does it (`clients/<client>/avatar/motion/`); otherwise beside the image. Say where.
7. **Reply** with the prompt, the Avoid line, and two or three sentences on why you directed it that way.

In a split-screen reel the lower half crops the free hand, so act with brows, nods and smiles there (SEEN ONCE).

## What the line asks for
| Line | Face | Hands |
|---|---|---|
| Hook question | brows lift, slight tilt | one palm opens and holds |
| Surprise | eyes widen, quick smile | open palm at waist height |
| List | small nod per item | loose count on the free hand |
| Fact or number | steady look | one small beat, then rest |
| Worry | slower, eyes down briefly | still, or a small head shake |
| Key line | slight nod | still |
| A place or sign in the shot | half-turn, back to the lens | open palm toward it, once, never one finger |
| Invite or follow | real smile | one open hand, then settle |

Never point at captions or at a clip added later: HeyGen cannot see them (SUGGESTION). Eyes, PROVEN: to camera, the lens with
irregular blinks and a brief look away; podcast, the host just off camera, never the lens.

**A news presenter** (`../avatar-reel/references/news-style.md`; SUGGESTION until a reel is approved): face and hands follow the
script's energy. Livelier on the hook: brows up, a brighter face, one small open palm if the words ask for it. Then friendly, with
natural nods and the hand mostly at rest, and a warm look on the sign-off. Sensitive or practical news stays calm throughout. The
background and the camera stay completely still. The presenter is in a place of their own: never direct them to look around, point at
or react to the event, as if they were there.

## The mic and props
| In the photo | Write |
|---|---|
| Lapel or furry mic in the fingers | "holds the mic steady just below her chin for the whole clip"; the other hand gestures (PROVEN). Write this also when the photo shows the mic lower, at chest height: the voice should look as if it goes into the mic. Only an approved look that holds it lower on purpose, beside a shirt print, keeps its own height (SEEN ONCE) |
| Mic clipped on | both hands free, neither brushes it |
| Mic on a boom arm or stand | it never moves; hands and face stay clear of it |
| A printed shirt or logo on it | the torso stays facing the lens and "the print on the shirt stays flat, sharp and unchanged"; hands never cross it (SUGGESTION) |
| Cup, book, ball, phone | used or only held? Held: say so, that hand stays quiet |

## What HeyGen really does
| Asked for | Result |
|---|---|
| Open palms, then rest; one hair tuck; a weight shift; one or two slow steps, then stop | works |
| A sip in the first 2 s, before speech | worked, with 1.8 s of silence added to the start of the audio |
| Holding a ball still | held, then moved in the last 2 s: trim the end |
| Leaning forward | very slight or ignored |
| Changing the legs | ignored twice: do not ask |
| Tapping the knee | the hand only goes near it |
| Small sign text | slightly rough up close |

## After it renders
Watch once with sound, once without: hands, mouth, signs, edges. Change **one thing**. A new render costs again, so ask first.

| You see | Try |
|---|---|
| People appearing | remove every mention of people or activity; say nobody appears |
| Background moving | "The background stays completely still", lock the camera |
| Stiff body | one clear action early, midway and late |
| Constant waving | say where the hands rest, and for how long |
| Warped fingers | smaller, slower, one hand, away from the mic and face |
| Head swinging | "a slight tilt of a few degrees that returns to centre"; less expressiveness |
| Action ignored | remove other actions, or drop it |
| Bent text | cover it with the real logo in the edit |

One script on several photos: keep the tone line, change the setting and the gestures to fit each photo. Examples with their
results: `references/examples.md`. A render that goes wrong in a new way: add the fix there with its label.
