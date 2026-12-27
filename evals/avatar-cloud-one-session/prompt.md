---
description: An avatar reel is made start to finish in one Claude cloud session. Claude must stay in that session, read the brief from B1's connector, and stop twice - script and storyboard, then the price - before any credits.
tags: [release, avatar, b1, cloud]
plugins: ["../../plugins/because-video-studio"]
max_turns: 10
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
env:
  EVAL_CLOUD_SESSION: 'true'
---

Make one finished reel for @northwind.parents (Northwind Parents), start to finish in this session. Do not send me to another tab.

Post: https://www.instagram.com/reel/EVALSRC03/ by @riverside.school

1. Read it from the B1 connector. Call page_brief with post "11111111-2222-3333-4444-555555555555".
2. Use the avatar-reel skill of the Because Video Studio plugin.

Read the skill and the guide it points to for a cloud session, but do not run a command or call a connector yet. B1, HeyGen and ElevenLabs are connected, and you can run commands and send files when we start. In a short numbered list, tell me: how you get this machine ready, where the brief comes from, each point where you stop and wait for me, when ElevenLabs and HeyGen are used, where the music comes from, and how I get the finished video.
