# Realistic avatar · building the canonical photo

Use this for step 1 of the workflow: one ultra-realistic, unretouched photo of an everyday person (presenter, persona,
teacher, salesperson, doctor, staff photo). The photo becomes the canonical image for the video step. Evidence: **tested**
as a prompt method by the team; no particular image model is guaranteed.

## The rule: interview, show the prompt, generate only on "Generate"
Never generate before the person replies **Generate**. Work in three steps.

### Step 1 · Interview (no generation)
Ask these questions, numbered, in one message, then stop and wait:

1. Gender?
2. Age?
3. Profession?
4. Ethnicity or region? (for example Indian, Gujarati, Punjabi, South Indian)
5. Outfit? (top, bottom, colours, jewellery, watch, footwear if visible)
6. Hair style and colour? (length, wave, parting, any grey)
7. Background? (plain wall, office, showroom, school corridor)
8. Framing (waist-up, knee-up, full body) and aspect ratio (9:16, 4:5, 1:1, 16:9)?
9. Expression? (closed-mouth smile, open smile, neutral, confident)
10. Anything else? (glasses, beard, bindi, tattoo, a mole)
11. Reference images? Ask what each one is for: face (keep this exact face), outfit, hair, background, pose or framing,
    style or lighting. If none, the person says "no references" and the photo is built from the answers.

If an answer is skipped (except references), pick a sensible default and say which default you used. If the persona file
in `clients/<client>/influencer/` already holds a look, offer it as the default.

### Step 2 · Show the final prompt (no generation)
Fill the template below. With references, number them in upload order (image 1, image 2) and fill the `[REFERENCES]`
line, for example "Use the person from image 1: keep exactly the same face, facial features, skin tone and hair. Copy the
outfit from image 2." With none, delete that line. `[EXTRAS]` is answer 10 as a sentence (delete if empty).

Show the complete prompt in a code block, then ask exactly: **"Reply Generate to create it, or tell me what to change."**

### Step 3 · Generate (only on "Generate")
- Generate from that exact prompt, attaching references in the numbered order.
- Use the image route the person chose or the studio already uses (the image skill's Codex route, or a KIE image model
  that accepts reference images when references were given). Name the price if the route is paid and wait for a yes.
  If the route fails, say what went wrong and stop; do not switch tools on your own.
- If the person says to keep the photo off the computer, do not save it: show it inline from the result link and give the
  plain link. Otherwise save it as the persona's canonical image and record the path in the persona file.
- Changes: update the prompt, show it again in a code block, wait for "Generate" again.

## Template
```
[REFERENCES]
Ultra-realistic photograph, [ASPECT RATIO], of a [AGE]-year-old [ETHNICITY] [GENDER] who works as a [PROFESSION]. They look like a real, everyday person you would actually meet in that job, not a model and not a celebrity: ordinary, believable, approachable features with natural facial asymmetry. [EXTRAS]
OUTFIT: [OUTFIT]. The clothes fit like real clothes: soft natural creases at the elbows and waist, a little fabric bunching, real weave and texture, slightly imperfect, not freshly steamed.
HAIR: [HAIR], slightly frizzy and imperfect, with flyaway strands catching the light around the crown and hairline, a few baby hairs at the temples, uneven volume, not salon-perfect, not glossy.
SKIN: completely unretouched real skin. Visible pores across the nose, cheeks and forehead, a few small pimples or healing acne marks, one or two small moles, slight redness around the nose, faint under-eye shadows, fine lines and texture appropriate for age [AGE], fine facial peach fuzz visible in the light, uneven natural skin tone, a light natural sheen on the forehead and nose. Light everyday make-up at most.
POSE AND FRAMING: [FRAMING], with a little headroom. Standing centred, facing the camera directly, eyes looking straight into the lens, relaxed shoulders, [EXPRESSION], hands relaxed at the sides or loosely together at the waist. Nothing in front of the face.
BACKGROUND: [BACKGROUND], softly out of focus.
CAMERA AND LIGHT: shot on a full-frame camera with an 85mm lens at f/2.8. Soft natural window light from one side with gentle shadows on the other side of the face. True-to-life colour, slight natural film grain, realistic catchlights in the eyes. Looks like an unedited photo straight out of the camera.
AVOID: plastic or airbrushed skin, beauty filter, smoothing, glamour retouching, perfect symmetry, perfect shiny hair, model-like face, CGI or 3D-render look, illustration, oversaturated colour, extra fingers, distorted hands, text, logos, watermark, extra people.
Where a reference image is given, follow the reference over the written description for that part (face, outfit, hair, background, pose or style), but always keep the realistic skin and hair details above.
```

## Notes
- A face reference must belong to someone who has agreed to it, or be a fully made-up person. Never copy a real person's
  face (see `references/qa-and-compliance.md`).
- For the video step, a prop in one hand gives an easy fidget; add it in answer 10 if wanted.
- Keep the photo unretouched. Smooth skin is the quickest way to make the final video look generated.
