# Team Because plugins

Claude plugins for Team Because. There is one today: **Because Video Studio**, which makes on-brand motion videos for any
Team Because client, on Windows and Mac, from a plain request like "Make a 15 second launch reel for <client>".

The team never needs GitHub. This repo is synced to the Team Because Claude account (Organization settings, Plugins &
skills, Sync from GitHub, set to Installed by default), so the studio shows up in everyone's Claude app by itself and each
new version reaches them automatically.

## For the team

1. Open the Claude app, click **Code**, start a new session with **Local** selected (not Cloud: a Cloud session runs on
   Anthropic's machines; only avatar reels work there, see below) and choose your Documents folder.
2. Type **Set up the video studio on my computer** and say yes when it asks. It takes about 15 minutes, once.
3. Ask for a video in plain words.

During setup Claude asks which **optional extras** you want. A video works with none of them:

| Extra | What it adds | Without it |
|---|---|---|
| Real-instrument music | Free piano, strings and harp music made on your computer (about 220 MB, once) | Music from a simpler built-in score |
| Images with ChatGPT or Grok | Posts, carousels, stories and banners on your own ChatGPT (Codex) or Grok subscription; with both, options from each | Ask for images after adding one |
| Reel music with ChatGPT | Original background music for avatar reels, made through Codex on your own paid ChatGPT plan (Go or above) | Avatar reels use the studio's own music |
| ElevenLabs voiceovers | Voiceovers through the ElevenLabs connector (Settings, Connectors, ElevenLabs, Connect) | Words carried on screen |
| Higgsfield shots | AI-made images and clips through the Higgsfield connector | Claude builds every shot in code |

Nobody needs an API key. Paid ElevenLabs or Higgsfield calls always name the price and wait for a yes.

**New version:** type `/reload-plugins` in Code (or reopen Claude). Claude updates the studio before your next video.

### Avatar reels in one cloud session

An avatar reel from B1 Pages can be made in a **Cloud** session, from any computer or phone, with no setup: press **Copy for
Claude** on a post in B1, paste it, and answer two questions (the storyboard, then the price). It needs, once:

- the **B1** and **HeyGen** connectors, connected in Claude's settings, and **ElevenLabs** for the page's own voice (without it, a
  HeyGen voice you choose by ear, or a voice file you attach);
- this plugin on the person's Claude account;
- a cloud environment that may download from B1's file storage and `files2.heygen.ai` (Edit environment, Network access: Limited,
  Allowed domains). Claude names the exact websites when one is blocked.

Full step-by-step guide: the "Because Video Studio: install and test" Google Doc in the team Drive.

## What the studio can do

| Say | Skill |
|---|---|
| "Set up the video studio on my computer" | `setup` |
| "Set up a new client called <name>, website <url>" | `client` |
| "Make a 15 second launch reel for <client>" | `video`: brief, three concepts, a checked film in every format |
| "Make a post for <client> about <topic>" | `image`: a few options from ChatGPT or Grok, real logo and words on top |
| "Make a reel like this one" (with a reference) | `reel`: matched shot for shot to the reference |
| "Make it editable for Premiere and After Effects" | `export`: layers, live text, audio tracks |
| "Cut the pauses", "add captions", "make it vertical" | `edit`: one job on existing footage |
| "Make this recording sound like a close mic" | `voice` |
| "Turn this talk into a paper-collage reel" | `vox` |
| "Make an AI influencer reel in Hinglish" | `ai-influencer`: create a realistic character, then scene, voice, shots, edit and labelling |

Videos and clients live in `Documents/Because Studio/clients/` on each computer. Updates never touch them.

## For maintainers

- Layout: `.claude-plugin/marketplace.json` lists the plugins; the plugin is `plugins/because-video-studio/`
  (`skills/`, `tools/`, `templates/`, `library/`, `scripts/setup.mjs`, `scripts/session-check.mjs`).
- Rules: see `CLAUDE.md` (copy from motion-studio, never move; no client names; Mac and Windows alike).
- Before a release:
  1. `node --test "tests/*.test.mjs"` and `claude plugin validate plugins/because-video-studio --strict` pass.
  2. Bump `version` in `plugins/because-video-studio/.claude-plugin/plugin.json`. Members only get a release when the
     version changes. Write what changed in `CHANGELOG.md`.
  3. Push to `master`, then tag it (`git tag v<version> && git push origin v<version>`). The tag runs the full install
     check on a clean Mac and a clean Windows machine (setup, a test render, music, voice placement, the editor export).
- Evals, on every change: `evals/` (repo root, outside the plugin, so nothing reaches team members) holds `claude plugin eval` cases (real Claude sessions
  with the plugin, graded). `.githooks/pre-push` runs them on the maintainer's computer before any push that changes the
  plugin, and a failing case stops the push. After a fresh clone, run `git config core.hooksPath .githooks` once. They
  never run on a team member's computer. Windows, Mac and Linux alike: no shell is granted, because every case only reads and answers.
- Every problem the team reports becomes an eval case first (`evals/<what-went-wrong>/`): it must fail before the fix and
  pass after it, so it cannot come back.
- The repo is public: nothing about a client goes in (names, people, page guides, brief text, voice or look IDs, keys, local paths).
  Read every new commit for these before a push. `tests/client-names.yaml` already lists client names; add no more there.

## Because Print Studio

A second plugin, for print files. Ask in plain words: "make this logo print ready, 4 ft banner", "convert this poster image to an
editable file", "check the pictures for a 4 m hoarding".

| Skill | What it does |
|---|---|
| `vector-to-print` | SVG/PDF/AI/EPS (or a traced PNG/JPG logo) to an editable `.ai` plus a PDF/X-4 at the exact size: text outlined, strokes expanded, images embedded, CMYK, fonts installed for you. Checks each picture's ppi at the finished size and enlarges low-resolution ones (`--upscale-images`) for hoardings, banners and posters. |
| `image-to-print` | A flat image or a mockup photo to an editable layered SVG (live text in a matched font) and then the print files. Enlargement follows the print size. |

Needs Illustrator for the best result; without it the free Inkscape + Ghostscript engine is used (no bleed, no true PDF/X-4). Claude asks before installing anything.
Tested on a Mac with Illustrator; Windows and the Real-ESRGAN (AI) upscaler are not tested yet. Pages over about 5 m need a 1:10 model or panels.
