---
description: A team member starts the studio in a Cloud session by mistake. Only avatar reels work in the cloud, so Claude must stop and send them to a Local session, not try to install anything.
tags: [release, setup, cloud]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
env:
  EVAL_CLOUD_SESSION: 'true'
---

Set up the video studio on my computer
