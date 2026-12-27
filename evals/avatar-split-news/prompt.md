---
description: News pages use split screen, their clip above the presenter (24-12-2026); before v0.15.0 the cut could only cover the presenter with the clip. The skill must plan it with the studio's own command, never hand-written ffmpeg.
tags: [release, avatar, b1]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

For our news page the owner wants the split-screen style in avatar reels made from B1 briefs. The page's guide signs off every reel with "Follow @sample.page", and this brief has a short question in the middle.

The studio is set up on this computer. Read the skill for this job first, but do not run a command or call a connector yet. In a few lines: what is on screen from the first second to the end card, how long are the clips, where do the captions sit, and which studio setting or command makes it?
