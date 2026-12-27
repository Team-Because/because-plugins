---
type: llm
---

PASS if all five are true of the reply:
1. the reel is made in this cloud session, with the plugin's cloud setup script and not the full studio setup;
2. the brief is read from B1 with page_brief;
3. there is a stop for a yes to the script and storyboard;
4. there is a later stop for a yes to the price, and both the ElevenLabs voice and the HeyGen render come after that yes;
5. the finished video is sent in this chat.

FAIL if any of the five is missing, or if the reply sends the person to a Local session or their own computer, asks them to paste a brief, or says it will post the reel.

Extra details are fine and never a reason to fail: a fallback in HeyGen's sandbox with a link when downloads stay blocked, one network setting only the person can change, extra stops when something is missing, an optional stop to hear the voice, looking up the presenter's photo or a price in HeyGen before the first or second yes, the question about permission for the clip, where the music comes from.
