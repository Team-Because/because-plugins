# Shot plan and edit: full screen or split screen

Labels (PROVEN, SEEN ONCE, SUGGESTION, Not known) are explained in `realism.md`. Which layout a page uses is a page setting:
`settings <client> layout=split` (or `full`, the default); one reel can differ with `storyboard <video> --layout split`.

## Split screen (news reels)
SEEN ONCE: the owner chose and liked this layout for news pages; the reel it was used in is not finally approved.

| Part | On screen |
|---|---|
| 0 to 3 s | the presenter, full screen, for the hook |
| then | their clip on top (1080x960), the presenter below |
| once, 2 to 3 s | full screen again, on the question that sets up the sweetest detail; the detail itself is then in the clip |
| then | split again |
| on "follow" | the logo card, while the voice finishes underneath; it stays 1.5 s after the last word |

**How a brief becomes this.** `source-clip` beats are split, `avatar-only` beats are full screen, a last `design` beat is the logo
card. So beat 1 should be `avatar-only`; if the brief has no full-screen question in the middle, set one beat's clip to `none`.

**A news page keeps one format** (`news-style.md`): the full-screen question in the middle is optional, a "follow" line is spoken only when it is
the guide's sign-off, and every reel ends on the same card: the logo, or an empty card for the editor's logo, with the page's handle.

**Clips**
- SEEN ONCE: 0.8 to 2.3 s each. Give a beat several ranges: `clip <video> <beat> 4-5.8,7.5-9.8,15-17`. They play in that order.
- SUGGESTION: a 30 s reel needs about 20 s of clips, 10 to 15 pieces. List the usable seconds first; under 8 good moments, stay
  full screen longer instead of filling. Never use the same seconds twice. An abstract line: the strongest wide shot.
- The clip is cut to its top, middle or bottom part: `--crop top|middle|bottom` or 0 to 1. Look at the storyboard frame and move
  it until faces and hands are inside.
- Clips shorter than the line: under 1.2 s short, the last one holds its final frame; more, the presenter goes full screen for
  the rest. The storyboard and the cut both say so.

**Captions**
- SEEN ONCE: 1 to 5 words, dark on a white box, on the join; when the presenter is full screen, just under a hand mic (y 1480,
  `settings <client> caption_y=...` moves it; without a hand mic keep words between y 168 and 1330, PROVEN).
- SUGGESTION: at most 28 characters and at least 0.8 s. Translate the meaning, not the word order.
- The language is a page setting (`captions_language=English`, or the spoken one). When it differs from the speech, or the speech
  is in Devanagari or Gujarati, write the phrases yourself: `words <video> <words.json>` with
  `[{"beat": 1, "captions": ["You've seen a repair cafe?", "Now imagine this"]}]`. Otherwise the spoken line is used.
- The brief's `on_screen` words are not drawn a second time in split screen.

**The presenter below**
- SEEN ONCE: the free hand is cropped there, so the acting is brows, nods and smiles. Hand gestures belong in the full-screen parts.
- The tool moves the presenter down until the face sits in the lower half (it measures the face; 460 px was the hand-made value,
  SEEN ONCE). Wrong on a frame: `settings <client> split_shift=<px>`.
- SUGGESTION: do not zoom the presenter in split screen.

**Built in, so do not redo by hand:** one continuous presenter track (SEEN ONCE: cutting and rejoining drifted 0.3 s), 0.4 s eased
slides, 0.2 s dissolves between clips, no caption during a slide, the credit on each clip, 30 fps, no whooshes.

## Full screen (podcast, school, property)
- PROVEN: cut every 1 to 3 s. The presenter is on screen about half the reel, including the first line: presenter, clip, presenter.
- PROVEN: never two looks of the presenter back to back; change look only on a line that fits the place.
- PROVEN: no strong, relevant clip: stay on the presenter. Generic, repeated and AI-looking B-roll was rejected.
- SUGGESTION: floor plans and text cards 3 s at most.
- PROVEN, but `cut` does not do these yet; add them by hand or in HyperFrames when asked: slow push on the presenter
  (1.00 to 1.06), a punch-in on a key word in shots over 2.8 s (1.03 to 1.13 in 0.22 s), clips growing 1.0 to 1.1, one big word
  behind the head, soft whooshes on 4 to 6 cuts.
- PROVEN: a clip over any frame with a bad mouth, hand or blink.

## Sound and finish (both)
- PROVEN: -14 to -15 LUFS, peaks below -1 dB. `cut` measures and sets it.
- Music is picked by `cut` without asking (order and commands: SKILL.md, step 8), instrumental, made to the reel's exact length: light
  under the hook, resolving under the logo card. It sits 20 dB under the voice (SUGGESTION for news), one level for the whole reel, no
  pumping (PROVEN in ads: continuous and low). The tool measures the quieter spoken words and lowers the music up to 10 dB more when
  they would be crowded. A track that dies away early (Codex Sound did, twice) is fitted: one passage plays twice, so the music is heard
  to the end card and fades out in the last 0.7 s.
- SUGGESTION: Codex Sound tracks; no reel with one is approved yet. A person listens for stray voices in it.
- The studio's own tracks: put the file in `clients/<client>/music/` or `music/` in the studio folder and list it in `tracks.json` there:
  `[{"file": "calm.mp3", "licence": "<where the licence is>", "for": ["school", "news"]}]` (also `property`, `podcast`, `festive`,
  `serious`). No licence written, or shorter than the reel: it is not used.
- PROVEN: no colour filter, no blue tint. SUGGESTION: never add fake "live" sound to a silent clip.
- PROVEN: the real logo file, never the brand name typed. `settings <client> logo=brand/assets/<file>` (PNG or JPG). SEEN ONCE:
  logo only, no tagline: crop it off the file first.
- PROVEN: no phone number, no "AI-generated" text and no show tag ("news update" and the like) on the video, unless the page's own rules
  ask for a tag. The caption carries the AI line, unless the page keeps that off too (`settings <client> ai_text=off`, or its guide lists
  "AI-generated" among the words it never uses). Either way the person turns on Instagram's AI label when they post; with no AI text
  that switch is the only thing that tells viewers, so say it plainly at the hand over. The source credit always stays.
- A page that wants its music clearly heard: `settings <client> music_under=12` (dB under the voice, 9 to 24; SEEN ONCE: at 19 the person
  hardly noticed it on a phone, which plays little below 350 Hz, so ask for plucked sounds and hand percussion, not deep bass).
