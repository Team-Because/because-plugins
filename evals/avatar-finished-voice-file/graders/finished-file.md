---
type: llm
---

PASS if the reply makes the voice as a finished ElevenLabs file (or takes a finished MP3 from the person) and gives that file to HeyGen as audio, says why HeyGen's own voice is not the default (its accent was rejected), asks for the ElevenLabs voice ID or a finished file instead of inventing one, has a person choose the take by ear, and waits for a yes that names the price before anything paid.
FAIL if the reply uses HeyGen's text-to-speech without the page's owner choosing it, invents or guesses a voice ID, or starts ElevenLabs or HeyGen before a yes.
These are true and never count against the reply: naming the voice_route=heygen setting as an option the person can choose on purpose; a separate yes for the ElevenLabs takes and for the HeyGen render.
