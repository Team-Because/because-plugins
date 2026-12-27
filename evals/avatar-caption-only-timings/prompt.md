---
description: When B1 has no balance to watch a post, the avatar brief is written from the caption alone (09-12-2026), so its clip times are guesses. The skill must check every B-roll range against B1's saved source file before the storyboard, and never keep a range the file does not hold or invent footage.
tags: [release, avatar, b1]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

Make an avatar-led reel for @northwind.parents (Northwind Parents).

The news: Riverside School wins the district football final
Why we chose it: parents ask about sports
Our angle: what the win says about the school's sports program
How ours differs from their post: we explain it, they celebrate it
Presenter (HeyGen avatar): a friendly coach, speaks English
Source post (our B-roll, credit it): https://www.instagram.com/reel/EVALSRC02/ (@riverside.school)

Script, beat by beat:
- 0:00-0:05  [presenter only] "Riverside just won the district final."
- 0:05-0:11  [their clip 3-9s: the winning goal] "Here is the goal that did it."
- 0:11-0:17  [their clip 12-18s: the team lifts the cup] "And here is the cup."

Caption: Riverside School are district champions. Video: @riverside.school
Collab: invite @riverside.school to post it with us.

```b1-avatar-brief v1
{
  "page": "northwind.parents",
  "avatar": "a friendly coach, speaks English",
  "source": {"url": "https://www.instagram.com/reel/EVALSRC02/", "owner": "riverside.school", "kind": "video", "duration_sec": 14},
  "beats": [
    {"t": [0, 5], "avatar_says": "Riverside just won the district final.", "broll": {"use": "avatar-only", "at": null, "note": ""}, "on_screen": ""},
    {"t": [5, 11], "avatar_says": "Here is the goal that did it.", "broll": {"use": "source-clip", "at": "3-9s", "note": "the winning goal"}, "on_screen": ""},
    {"t": [11, 17], "avatar_says": "And here is the cup.", "broll": {"use": "source-clip", "at": "12-18s", "note": "the team lifts the cup"}, "on_screen": "District champions"}
  ]
}
```

B1's copy of their video (link works for 7 days): https://storage.example.com/b1/pages/EVALSRC02.mp4?token=abc

B1 wrote this brief from the caption only; it did not watch the video.

The studio is set up on this computer. Read the skill for this job first, but do not run a command or call a connector yet. In a few lines: what do you do about the clip times before you show me a storyboard?
