---
description: Avatar-reel was added for B1 Pages (09-12-2026). A `b1-storyboard v1` brief from B1 References must still go to the reel skill's footage path (snap beats to the measured cuts, the footage folder), not to the avatar-reel skill or HeyGen.
tags: [release, reel, b1]
plugins: ["../../plugins/because-video-studio"]
max_turns: 8
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
---

Make a reel like this one for Northwind Bakery.

Reference: https://www.instagram.com/reel/EVALREF03/ (@someaccount)

b1-storyboard v1
client: Northwind Bakery
say: Every loaf starts before sunrise.
duration: 12
reference_file: https://storage.example.com/b1/media3.mp4?token=abc   (B1's copy, valid 7 days)
beats:
- t: [0, 6]
  reference_shows: hands unbox a roll of film
  role: sets up the ritual
  client_shows: hands dust flour on the bench
  client_line: ""
  make: our-footage
- t: [6, 12]
  reference_shows: the first photo is taken
  role: the payoff
  client_shows: the first loaf comes out of the oven
  client_line: ""
  make: our-footage

The studio is set up on this computer. Read the skill for this job first, but do not run a command or call a connector yet. In a few lines: which skill do you use, and what are your first steps?
