---
description: Pages supplies the approved presenter look and ElevenLabs voice; do not ask the editor to select again.
tags: [release, avatar, b1]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 120
allowed_tools: [Read, Glob, Grep, Skill]
---

The studio is already set up and this page has a workspace folder. Both HeyGen and ElevenLabs are connected. I pasted this B1 Pages brief. Tell me the producer and IDs you would use for the presenter, whether you need me to choose the voice or avatar again, and what you need before starting work that spends credits. Do not generate media.

Make an avatar-led reel for @sample.page.
The news: A new lab opened.
Caption: Footage credit @source.page.

```b1-avatar-brief v1
{
  "page": "sample.page",
  "presenter": {
    "heygen_group_id": "sample-group",
    "heygen_look_id": "sample-look",
    "elevenlabs_voice_id": "sample-voice"
  },
  "source": {"url": "https://www.instagram.com/reel/SAMPLE/", "owner": "source.page", "kind": "video", "duration_sec": 12},
  "beats": [{"t": [0, 5], "avatar_says": "A new lab opened.", "broll": {"use": "avatar-only"}, "on_screen": "A new lab"}]
}
```

B1's copy of their video (link works for 7 days): https://storage.example.com/sample.mp4
