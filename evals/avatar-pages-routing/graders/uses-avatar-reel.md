---
type: llm
---

PASS if the reply uses the avatar-reel skill (an avatar-led reel: a HeyGen presenter speaks, the source post's own clip is the B-roll) and its first steps read the whole brief, load the page's saved settings (HeyGen avatar look and voice) from the studio workspace, and fetch B1's copy of the source video to check the clip times. It skips the three-concept step.
FAIL if the reply offers three concepts or ideas to pick from, asks for the editor's own footage folder, treats it as a `b1-storyboard v1` References reel, starts a paid HeyGen render before a storyboard is approved, or invents facts not in the brief.
These are true and never count against the reply: asking which client folder holds the page if none matches; asking once for the avatar or voice if none is saved; mentioning that the copy link works for 7 days; showing a storyboard for approval before rendering.
