---
name: setup
description: One-time setup of the Because Video Studio on this computer (Mac or Windows) - installs the free tools, builds the studio folder, asks which optional extras they want (real-instrument music on this computer, images and reel music with their ChatGPT subscription through Codex, images with their Grok subscription through the Grok CLI, ElevenLabs voiceovers, Higgsfield generated shots) and connects them, then renders a 3 second test clip. Use when someone types setup, says "set up the video studio on my computer", "get my computer ready for videos", "install the video studio", "it says setup has not run", "the video tools are not working", "repair my studio", "add ElevenLabs to my video studio", "add Higgsfield", "add the music engine", "add image generation", "set up Codex", "connect my ChatGPT for images", "make the music with ChatGPT", "set up Grok", "add Grok", or when the session note says setup is missing or out of date. Also use before the first video on a new computer.
---

# Setup

The person may never have used a terminal. Speak like a calm colleague: plain words, one idea per sentence, never paste raw
error output. Explain any problem in one line and say what you are doing about it.

Plugin folder: `${CLAUDE_PLUGIN_ROOT}`. The setup record lives in `~/.because-video-studio/config.json`
(Windows: `%USERPROFILE%\.because-video-studio\config.json`).

## 0. Check this is their computer
If the session note says this is a Cloud session, or `echo $CLAUDE_CODE_REMOTE` prints `true`, stop: setup is for their own
computer. (An avatar reel from B1 Pages is the one thing that works in the cloud; the avatar-reel skill gets that machine ready by
itself, without this skill.) Say: "This session is running in the cloud. Start a new session in Code, choose Local (not Cloud) and
your Documents folder, then ask me again." Do not try workarounds such as another browser.

## 1. Say what is about to happen
"I'm setting up your video studio. It installs a few free tools, takes about 10 minutes, and happens once. Your computer may
ask for permission to install things; say yes."

## 2. Make sure Node.js 22 or newer is there
Run `node --version`. If it is missing or older than 22:
- Mac: `brew install node` if Homebrew exists; otherwise ask them to install the LTS version from https://nodejs.org and come back.
- Windows: `winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements`.
Then ask them to close and reopen Claude if `node` is still not found (the new PATH only reaches new windows).

## 3. Two questions, in one AskUserQuestion call
1. **Where should your studio folder live?** Options: `Documents/Because Studio` (Recommended), Desktop, somewhere else (they
   type it).
2. **Which extras do you want?** (multiSelect; every one is optional, and a video works with none of them)
   - **Real-instrument music on this computer** (Recommended): free piano, strings and harp music made by Claude, about 220 MB
     once. Without it, videos still get music from the simpler built-in score.
   - **Images and music with your ChatGPT subscription** (Recommended if they have a paid ChatGPT plan):
     posts, carousels, stories and banners, and original background music for avatar reels, made through Codex, OpenAI's tool, on
     their own ChatGPT plan. No extra cost; they sign in once in the browser. Music needs a paid plan, Go or above.
   - **Images with your Grok subscription**: the same kind of pictures through the Grok CLI, xAI's tool, for people on a
     paid Grok plan. Can be picked together with ChatGPT; then options come from both.
   - **ElevenLabs voiceovers**: for people who have an ElevenLabs login (the video content team). Without it, videos carry
     their words on screen.
   - **Higgsfield generated shots**: AI images and clips, for people with a Higgsfield login. Without it, Claude builds every
     shot in code.
Skip a question whose answer is already in the config (`workspace`, `music`, `codex`, `grok`, `connectors`) unless they ask to change it.
Never ask for passwords or API keys; nobody needs one.

## 4. Run it
Run in the background and keep them posted every minute or two in plain words ("installing the render engine..."):
```
node "${CLAUDE_PLUGIN_ROOT}/scripts/setup.mjs" --workspace "<their folder>" --music|--no-music --codex|--no-codex --grok|--no-grok --connectors elevenlabs,higgsfield|none
```
Pass `--music` or `--no-music`, `--codex` or `--no-codex`, `--grok` or `--no-grok`, and `--connectors` from their answers; the script remembers them for every later run.
Lines starting `OK` are done, `WARN` are optional, `FAIL` need action. The script is safe to repeat.
- Mac without Homebrew, or Windows without winget: say the one thing to install (Homebrew from https://brew.sh, or Windows
  "App Installer" from the Microsoft Store), offer to wait, then run again.
- A FAIL about ffmpeg or uv right after it installed them usually means the window needs restarting: ask them to reopen Claude
  and type `/because-video-studio:setup` again.
- Never ask for passwords. If the computer asks for one, say that is normal when installing software.
- `--check` reports without installing anything, for "is my studio OK?".

## 5. ChatGPT sign-in for images and music (only if they picked it)
If the script printed `Codex is installed but not signed in`, sign them in now:
1. Say: "A browser window will open. Sign in with the ChatGPT account you use for work, then come back here."
2. Run `codex login` (it waits until the browser sign-in finishes; give it up to 5 minutes). If no browser opens, run
   `codex login --device-auth` instead: it prints a short code and a web address; tell them to open the address, type the
   code and sign in.
3. Check with `codex login status`: it must say "Logged in using ChatGPT". Then say images are ready.
Their ChatGPT plan must include Codex (paid plans do; check at chatgpt.com if unsure). If the sign-in says the plan has no Codex,
say so in one line; everything else in the studio still works.
**Music:** Codex makes it with OpenAI's Sound, which is on by default for paid ChatGPT plans (Go or above) and has usage limits. A
managed workspace can switch it off (its admin decides). There is nothing to install and nothing to test here: the first avatar reel
uses it, and without it the studio's own music engine takes over by itself.

## 5b. Grok sign-in for images (only if they picked Grok)
If the script printed `Grok is installed but not signed in`, say "A browser window will open. Sign in with the account that
has the Grok subscription.", run `grok login` (give it up to 5 minutes; `grok login --device-auth` if no browser opens) and
check with `grok whoami`. If the script or `grok usage` says the plan is Free, say in one line that this account cannot make
pictures, and offer `grok logout` then `grok login` with the subscribed account. Never log out without their yes.

## 6. Connectors they picked (skip any they did not pick)
Look through your available tools for each one they chose.
- **ElevenLabs** picked but no ElevenLabs tools: "To finish voiceovers: in Claude, open Settings, then Connectors, find
  ElevenLabs, click Connect and sign in with your ElevenLabs login. Then start a new session." Until then videos use on-screen text.
- **Higgsfield** picked but no Higgsfield tools: the same steps with Higgsfield. Until then Claude builds every shot in code.
- Already connected: say so in one line. Not picked: say nothing about it.
They can add any extra later by saying "add ElevenLabs to my video studio" or "add the music engine": run setup again with
the new choice.

## 7. Finish
Show the test clip path from the script and tell them they are ready, with three things they can say:
"Set up a new client called <name>, website <url>", "Make a 15 second launch reel for <client>",
"Make a festive wish for <client> for Diwali", and if they picked images (either kind), "Make a post for <client> about <topic>". Then stop.
