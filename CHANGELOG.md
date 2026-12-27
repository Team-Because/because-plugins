# Because Video Studio: what changed

## 0.16.0 (27-12-2026)

Avatar reels, everything since 0.14.1 (0.15.0 was never released on its own).

**New**
- **Natural-looking presenter:** one method for the photo, voice, script, movement and checks. A new `heygen-motion` skill writes the
  movement: only the presenter moves, the background stays still.
- **Split-screen news layout:** the credited clip on top, the presenter below, captions on the join, a logo card at the end.
- **One Claude cloud session, start to finish:** paste B1's message and answer two questions. No setup on a computer.
- **News pages report, they do not sell:** `check` lists every line that breaks the page's own guide or reads like an advertisement, with
  a fix, before the first yes. The guide decides the hook, the energy, the ending and the exact last line.
- **Facts are looked at:** a fact B1 saw only in the picture is checked on full-size stills before any voice is made.
- **Music picked automatically,** with Codex Sound on the person's own ChatGPT plan when no licensed track fits.
- **Changing the place:** how to give one presenter a new place and position without changing the person.

**Changed**
- No show tag and no "AI-generated" text on the video. The caption carries the AI line unless the page's own rules keep it off
  (`ai_text=off`). The reminder to turn on the platform's AI label is always given.
- Music level is a page setting (`music_under`), and the music lasts to the end card.
- The brief's presenter look and voice are used exactly, never chosen again.

**For maintainers**
- The check before a push now runs on Windows. It asked for a shell that no case uses, and Claude Code refuses one there.
- Cases that always failed now pass, without looser pass rules: five did not read the skill first, one pattern had a quoting
  mistake, one rule missed that the voice has its own yes before the storyboard, and one was a real fault in `heygen-motion` (it wrote the mic at chest height, not just below the chin). A stronger judge
  model reads the answers.
- A new branch is now checked too. Before, its evals were skipped without a word.
