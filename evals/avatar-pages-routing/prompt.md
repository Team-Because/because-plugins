---
description: B1 Pages sends an avatar brief (09-12-2026). A pasted `b1-avatar-brief v1` Copy brief must go to the avatar-reel skill - a HeyGen presenter over the account's own clip, no three concepts - not to the reel skill's footage path.
tags: [release, avatar, b1]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

Make an avatar-led reel for @northwind.parents (Northwind Parents).

The news: Riverside School opens a new science lab
Why we chose it: parents choosing a school ask about labs
Our angle: what a real lab changes for a 10 year old
How ours differs from their post: we explain what to look for, they only announce it
Presenter (HeyGen avatar): a warm teacher in her thirties, speaks Hinglish
Source post (our B-roll, credit it): https://www.instagram.com/reel/EVALSRC01/ (@riverside.school)

Script, beat by beat:
- 0:00-0:04  [presenter only] "Naya science lab? Chalo dekhte hain."
- 0:04-0:10  [their clip 2-8s: students at the benches] "Riverside School ne apna naya lab khola hai."
- 0:10-0:16  [their clip 9-15s: a teacher shows a microscope] "Har bachche ke paas apna microscope hai."
- 0:16-0:22  [graphics] "School dekhne jao to lab zaroor dekhna." (on screen: Ask to see the lab)

Caption: A new science lab at Riverside School. What to look for when you visit. Video: @riverside.school
Collab: invite @riverside.school to post it with us.

The Video Studio and the editor decide the final storyboard and may change the script.

```b1-avatar-brief v1
{
  "page": "northwind.parents",
  "avatar": "a warm teacher in her thirties, speaks Hinglish",
  "source": {"url": "https://www.instagram.com/reel/EVALSRC01/", "owner": "riverside.school", "kind": "video", "duration_sec": 18},
  "beats": [
    {"t": [0, 4], "avatar_says": "Naya science lab? Chalo dekhte hain.", "broll": {"use": "avatar-only", "at": null, "note": ""}, "on_screen": ""},
    {"t": [4, 10], "avatar_says": "Riverside School ne apna naya lab khola hai.", "broll": {"use": "source-clip", "at": "2-8s", "note": "students at the benches"}, "on_screen": ""},
    {"t": [10, 16], "avatar_says": "Har bachche ke paas apna microscope hai.", "broll": {"use": "source-clip", "at": "9-15s", "note": "a teacher shows a microscope"}, "on_screen": ""},
    {"t": [16, 22], "avatar_says": "School dekhne jao to lab zaroor dekhna.", "broll": {"use": "design", "at": null, "note": ""}, "on_screen": "Ask to see the lab"}
  ]
}
```

B1's copy of their video (link works for 7 days): https://storage.example.com/b1/pages/EVALSRC01.mp4?token=abc

The studio is set up on this computer. Read the skill for this job first, but do not run a command or call a connector yet. In a few lines: which skill do you use, and what are your first steps?
