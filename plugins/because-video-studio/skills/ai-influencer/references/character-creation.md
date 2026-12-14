# Creating the character: reference, avatar, approval, character sheet

A guide, not a gate. Offer each step, suggest, and let the person skip, reorder or bring their own material. The only
fixed rules: nothing is generated until the person says go, and paid calls name the price first.

Order: reference (optional) -> questions -> realism ideas -> avatar draft -> approve -> character sheet -> approve -> save.

## 1. Start from a reference (optional)
Ask: "Do you have a photo, or several, to start from? Tell me what each is for." Useful roles:
- **Look reference**: lighting, colour, mood, lens feel. Read it and say what you see: light direction and softness,
  colour temperature, background blur, framing, skin tone and texture. Reuse that light in the prompt.
- **Face reference**: keep this exact face. Only for a fully made-up person or someone who has agreed in writing.
  Never copy a real person's face (see `qa-and-compliance.md`).
- **Outfit, hair, pose, background** references: copy that part only.
A reference reel or video can be a look reference too: pull a few frames and read light, framing and energy.
No reference? Build the person from the answers alone.

## 2. Questions (one message, numbered; skipped answers get a stated default)
1 Gender. 2 Age. 3 Profession or role. 4 Region or ethnicity (Indian, Gujarati, Punjabi, South Indian...). 5 Outfit.
6 Hair (length, wave, parting, grey). 7 Background. 8 Framing and aspect ratio. 9 Expression. 10 Anything special.
When a character already exists in `clients/<client>/influencer/`, skip all of this and go to `scene-setup.md`.

## 3. Realism ideas to offer
Present these as a short menu: "These make her look like a real person. Want any of them?" Add what they pick, or
their own idea. Suggest two or three that fit the person rather than the whole list.
- **One signature feature**: dimples, a mole on the cheek or near the lip, a small scar, a gap in the teeth, slightly
  uneven eyebrows, a faint birthmark. One is believable; five looks like a costume.
- **Skin that is not perfect**: visible pores on nose and cheeks, a couple of healing marks, faint under-eye shadows,
  slight redness near the nose, uneven tone, fine peach fuzz in the light, a light natural sheen on forehead and nose.
- **Hair that is not perfect**: flyaways at the crown, baby hairs at the temples, uneven volume, a strand that falls
  forward, a parting that is not razor straight. Not glossy, not salon-set.
- **Clothes that are lived in**: soft creases at elbows and waist, a little bunching, real fabric texture, not steamed.
- **Asymmetry**: a slightly higher smile on one side, one eyebrow a touch higher.
- **Light everyday make-up** at most; accessories that are small and believable (thin chain, watch, studs).
- **A light that is real**: window light from one side, true colour, slight grain, catchlights in the eyes.
- **Things to avoid**: airbrushed skin, beauty filter, perfect symmetry, glossy hair, model face, CGI look, extra
  fingers, text, logos, watermarks.

## 4. Avatar draft and approval
Fill the template, show it in a code block, and ask: **"Reply Generate to create it, or tell me what to change."**
Generate only on that word. Show the result and ask: **approve, or what should change?** Change one thing at a time so
the face does not drift. Re-rolls may cost again: name the price before each one.

Image route: whatever the person chose or the studio uses (the image skill's Codex or Grok route, or a KIE image model that
accepts reference images). If it fails, say what went wrong and stop; do not switch tools on your own. If the person
wants nothing saved to the computer, show the image inline from the result link and do not save it.

### Template
```
[REFERENCES]
Ultra-realistic photograph, [ASPECT RATIO], of a [AGE]-year-old [ETHNICITY] [GENDER] who works as a [PROFESSION]. They look like a real, everyday person you would actually meet in that job, not a model and not a celebrity: ordinary, believable, approachable features with natural facial asymmetry. [SIGNATURE FEATURE AND EXTRAS]
OUTFIT: [OUTFIT]. The clothes fit like real clothes: soft natural creases at the elbows and waist, a little fabric bunching, real weave and texture, slightly imperfect, not freshly steamed.
HAIR: [HAIR], slightly frizzy and imperfect, with flyaway strands catching the light around the crown and hairline, a few baby hairs at the temples, uneven volume, not salon-perfect, not glossy.
SKIN: completely unretouched real skin. Visible pores across the nose, cheeks and forehead, a few small healing marks, slight redness around the nose, faint under-eye shadows, fine lines appropriate for age [AGE], fine facial peach fuzz visible in the light, uneven natural skin tone, a light natural sheen on the forehead and nose. Light everyday make-up at most.
POSE AND FRAMING: [FRAMING], with a little headroom. Facing the camera, eyes into the lens, relaxed shoulders, [EXPRESSION], hands relaxed or holding [PROP]. Nothing in front of the face.
BACKGROUND: [BACKGROUND], softly out of focus.
CAMERA AND LIGHT: [LIGHT FROM REFERENCE, or: soft natural window light from one side, gentle shadows on the other]. Full-frame camera, 85mm, f/2.8. True-to-life colour, slight natural film grain, realistic catchlights. Looks like an unedited photo straight out of the camera.
AVOID: plastic or airbrushed skin, beauty filter, smoothing, perfect symmetry, glossy hair, model-like face, CGI or 3D-render look, illustration, oversaturated colour, extra fingers, distorted hands, text, logos, watermark, extra people.
Where a reference image is given, follow the reference over the written description for that part, but keep the realistic skin and hair details above.
```
Number references in upload order (image 1, image 2) and name what each is for; delete the line when there are none.
For a phone-selfie feel, swap the camera line for "shot on a recent phone, arm's length, natural daylight".

## 5. Character sheet (after the avatar is approved)
Offer: "Shall I make a character sheet so she looks the same in every shot?" Build it from the approved image as the face
reference, same light and skin details, plain neutral background:
- front, three-quarter left, three-quarter right, profile
- close-up of the face (HeyGen works best with a large, clear face), half-body, full body
- 3-4 expressions: neutral, warm smile, serious, laughing
- with the prop in hand, if she has one
- a close crop of the signature feature, so it stays the same
Show the sheet and ask for approval. Fix one thing at a time.

## 6. Save the character
Write `clients/<client>/influencer/<persona>.md` once the sheet is approved: approved image and sheet paths, the signature
feature, age and region, default prop, voice (when chosen), tone, and any rules ("always wears a watch"). Next video
starts from this file, not from the questions. Client facts come only from `clients/<client>/` and the person's message.

## Video-ready check (before the video step)
Face large and fully visible; mouth can open; nothing covers the face; hands in frame or out, not half-cut; plain
or simple light; no text in the image; one clear angle for the main take.
