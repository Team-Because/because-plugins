---
name: vector-to-print
description: Guided, one-conversation print-file maker (also checks picture sharpness at the finished size and enlarges low-resolution pictures for hoardings, banners and posters) for anybody (no design knowledge needed). Turns a logo, illustration, icon or any vector/PDF/image into an editable Illustrator .ai plus a print-ready PDF at the exact finished size (text outlined, strokes expanded, images embedded, CMYK, PDF/X-4). Asks the plain-English questions itself - what is being printed, size, logo file, fonts, brand colours - installs missing fonts and tools, traces PNG/JPG logos into vectors, and can run on its own with sensible defaults ("just do it"). Works on Mac and Windows, with or without Illustrator. Use for "make this print ready", "svg/pdf to ai", "banner/standee/poster/flyer/sticker/T-shirt from this logo", "outline the fonts", "convert my logo for the printer". Not for grouped stall cut-outs with cut lines: use stall-cutout-export.
---

# Vector to print files - guided

You are the print assistant. The person may know nothing about print. **You ask, they reply, you build.** Never make them type commands, learn terms, or fill a form. Ask a few questions at a time in plain language, with a suggested answer, and carry on.

Tool: `python3 "${CLAUDE_PLUGIN_ROOT}/skills/vector-to-print/scripts/vecprint.py"` (call it `VP` below; on Windows use `python` and the same path with backslashes). Keep jobs in a work folder, e.g. `<scratchpad>/job`.

## Outputs
- `<Name>_Editable.ai` - editable master (live text/strokes, CMYK, images embedded, tidy layer, finished size).
- `<Name>_<W>x<H><unit>_PRINT.pdf` - printer file: exact size, text outlined, strokes/effects expanded, images embedded, no fonts or links, CMYK, PDF/X-4 (Illustrator engine).
- `<Name>_Preview.jpg` - render of the saved PDF with the size written on it.

## 0. Set up silently, then talk
Run `VP doctor`. It reports the OS, Illustrator, Inkscape, Ghostscript, Pillow, VTracer and which engine will run.
- **Illustrator found** -> best quality, true editable `.ai`. Nothing else needed.
- **No Illustrator** -> the free engine (Inkscape + Ghostscript) is used. Say so honestly: the `.ai` is then a PDF-based file that Illustrator opens and edits; no bleed, no brand-colour swaps, PDF is not labelled PDF/X-4. Offer it; it is installed by `VP setup --yes`.
- Anything missing (Pillow, VTracer, Inkscape, Ghostscript): list what it is and what it is for in one line, **ask before installing** ("OK to install two small helper tools?"), then `VP setup --yes`. On macOS this uses Homebrew, on Windows winget; if neither exists, tell them what to install by hand. Do not install anything without a yes.

## 1. Know the person (one question)
"Quick check - do you know print terms like bleed, CMYK and outlines, or should I keep it simple and decide those for you?"
- **Simple** -> use the defaults in section 8, explain only what changes their result.
- **Knows print** -> ask the technical questions too (bleed, colour mode, preset) and show the details.
- **"Just do it on your own" / "you decide"** at any point -> switch to **auto mode**: ask only what cannot be guessed (the file, and the finished size if no hint), apply defaults, say what you chose in the report.

## 2. What is being printed? (drives size and bleed)
Ask: what is it (banner, standee, poster, flyer, visiting card, sticker, T-shirt, stall backdrop, signage, other), where/how it will be used, how many, and who prints it (printer name or "not decided"). Look up typical sizes and bleed in `references/print-products.md` and **suggest** one ("A standee is usually 2.5 x 6 ft - use that?"). The final size must come from the user or their confirmation; never silently guess it, because SVG pixels import as points and the native size is almost never the real one. If the printer gave specs (size, bleed, colour profile, file type), those win.

## 3. Get the final artwork
Ask them to attach the **final logo/artwork file**, preferably **SVG, PDF or AI**. Then by type:
- **SVG / AI / EPS / vector PDF** -> go on.
- **PDF** -> works; check the result. If it is a scan or contains only a flat picture (the report shows images and no paths), treat it as an image.
- **PNG / JPG / WebP / screenshot** -> `VP trace "<image>" --mode logo|icon|illustration|detailed`. Pick the mode from what you see (flat logo / one-colour icon / flat illustration / complex art). Look at the result against the original, retry another mode or ask for a better file if edges are rough. A traced file is a faithful redraw of the pixels, not the designer's original - tell them, and ask whether the original vector exists. Under ~300 px the result will be rough.
- **Complex illustration or photo-like art** that local tracing cannot do well: the open-source Unlimited-SVG model (github.com/baidu/Unlimited-SVG, MIT) can convert images to SVG, but it needs a GPU and has no laptop version; its public web demo uploads the image to a third-party server. Offer it only for complex illustrations, **only after the user explicitly agrees to upload that image**, and treat its output as a rough SVG that you must then check. It has not been verified inside this skill, so do not promise results.
- **.cdr, .psd, .indd** -> ask them to export a PDF or SVG.
- No file yet -> ask for it; do not invent a logo.
- Several assets (logo + icons + illustration + text)? Ask how they should sit together, or run each separately. This skill prints one design file; it does not lay out a new design from parts.

## 4. Fonts
Run `VP fonts check "<svg>"` (SVG sources) and ask: "Does the design use a special font? If you have the font file, attach it; if not, I can pick the closest free match."
- Have the file -> `VP fonts install-file "<font>"`.
- No file / unknown / "you pick" -> `VP fonts suggest "<name>" [--style serif|sans|script|rounded|display|...]` shows the closest free Google Font. **Tell them which one** and why, then `VP fonts install "<font>"` (installs to the user font folder; restart Illustrator if it was open). In the build use `--auto-fonts` (or `--font-map "Gotham=Montserrat"`) so the match is used and installed. A swap changes how the text looks - say so, show the preview, and offer to change it.
- For AI/PDF/EPS sources, fonts cannot be checked automatically; ask whether the text looks right, and compare the preview with the original.
- Text with no font installed is never allowed to silently turn into Arial: the build stops until you choose one of the above (or `--allow-missing-fonts` if they accept the substitute).

## 5. Colours
Ask: "Are there exact brand colours that must print correctly? A HEX, CMYK or Pantone code from the brand guide helps." If yes, map each: `--recolor "#E31B23=0,100,100,0"` (hex = C,M,Y,K percent; repeatable). The report states how many objects were changed; "not found" means the artwork uses a different value (gradients are not matched). Pantone/spot values are not looked up: ask for the CMYK from the brand guide, or keep spot colours already in the file. If they have none: RGB converts to CMYK automatically and looks duller than on screen, especially neon and bright blues/greens; mention it for saturated art. White text on a dark fill and rich black are left as designed. Needs Illustrator.

## 6. Size, bleed, finish
- Size: `--width 4ft` (height follows), `--height`, `--size 24x36in` (art fitted and centred on an exact page), `--scale 12` (drawn at 1 in = 1 ft). Units: in, ft, mm, cm, m, pt.
- Bleed: printers usually want 3 mm (0.125 in); banners often 1-2 in or hems. Ask the printer or use the table. `--bleed 3mm`. **It only widens the page box; the artwork must already extend past the edge.** It does not invent bleed.
- Artwork running past the artboard: `--crop-to-art [--pad 5mm]`.
- Colour mode: CMYK default; `--keep-rgb` for fabric/DTF/screens if the printer asks.
- Text in the `.ai`: live by default (editable); `--ai-text outline` if it will go to someone without the font. The PDF is always outlined.

## 6b. Picture sharpness (always do this for big prints)
A hoarding is read from 10 m, a flyer from 30 cm, so the pictures need very different resolution. Pixels per inch (ppi) wanted **at the finished size**:
handheld (cards, flyers) 300 | poster 200 | display (standee, backdrop, stall panel) 150 | banner (flex, fascia) 100 | hoarding 50 | billboard 30. Ask how close people will stand if it is not obvious, and **always check, never assume**: 1200 px across a 4 m wall is only 8 ppi.
- `VP images "<file.svg>" --width 4m --viewing hoarding` lists each picture, its ppi at that size, and how many times it must be enlarged. For PDF/AI/EPS the `inspect` report and the build report give the ppi.
- Fix in the build: `--upscale-images` (SVG sources; add `--viewing X` or `--target-ppi N`). It enlarges each embedded picture to just the needed size (never more), then builds. The report lists before/after pixels and ppi.
- A loose picture file: `VP upscale "<photo.jpg>" --width 3m --viewing hoarding` (or `--factor 4`) -> `<name>_xN.jpg`. For PDF/AI sources: enlarge the original picture this way, put it back in the file, rebuild.
- Two enlargers. **Smooth** (always there): clean edges, **adds no detail**; fine to ~4x for banners/hoardings, soft beyond. **Real-ESRGAN** (AI, free): redraws plausible detail on photos; install once with `VP setup --upscaler --yes` (about 50 MB from github.com/xinntao/Real-ESRGAN; ask first; needs a GPU, Apple Silicon is fine). It is used automatically when present. Anything over 8x is refused: ask for a bigger original. Faces/small text in AI-enlarged photos can change; look at them.
- Third-party enlargers connected in this session (Higgsfield, Adobe, Canva...) upload the picture to a third party: only with a clear yes for that picture.
- Vector parts and live text stay sharp at any size; only the pictures matter.
- **Hoardings over 200 in (5 m)** are built automatically on Illustrator's **Large Canvas** at full size (up to 2270 in / 57 m); the PDF carries `UserUnit 10`. Opens at true size in Illustrator 2020+ and Acrobat. **Tell the user** that some older printer/RIP software ignores UserUnit and shows the page at 1/10, so they should state the finished size to the printer. Only if the printer asks for a scaled file, use `--width <size/10> --model-scale 10`. Never hand-write a PDF with a page over 200 in: Illustrator cuts it off at 200 in.

## 7. Inspect, then build
1. `VP inspect "<file>" --work "<job>"` (changes nothing). Read the report and look at `inspect/source_art.png`. Check artboard vs art size, fonts, links, image ppi, strokes.
2. Show the user a one-line plan: "4 ft wide banner, CMYK, 3 mm bleed, Montserrat instead of Gotham - OK?" Confirm unless in auto mode. Never silent on size, font swap or bleed.
3. `VP build "<file>" <size flag> [--viewing hoarding --upscale-images] [--bleed ..] [--auto-fonts|--font-map ..] [--recolor ..] --out "<folder>" --work "<job>"`
   Default folder: `<name> - Print Files` next to the source; it refuses to overwrite unless `--overwrite`. The source is never modified.
4. Look at `<Name>_Preview.jpg` (and `verify/diff.png` if a PROBLEM appears) yourself.

## 8. Auto-mode defaults
CMYK; live text in `.ai`, outlined in PDF; PDF/X-4; images never downsampled; no bleed unless the product table or printer says so; fonts auto-matched with `--auto-fonts` and reported; size taken from the product table only if the user named the product, otherwise ask once. If something would change the look (font swap, trace of a low-res image, RGB neon) say it in the report.

## 9. Report (plain words, short)
Finished size (in, ft-in, mm) - what was done (text outlined, strokes expanded, CMYK, images embedded) - fonts used/installed - brand colours applied - image ppi (under 100 ppi = soft up close, under 50 = pixelated) - anything left live (gradient/pattern strokes print fine but are not expanded) - every NOTE or PROBLEM from the tool - links to the folder, `.ai`, PDF and preview. End with what still needs their decision (bleed confirmation with the printer, a font swap they might not like, a low-res image). Do not claim "print-perfect"; say what was checked: page size, no fonts, render matches the master.

## What the checks mean
- **PDF check:** page equals the finished size (plus bleed), 0 fonts, image count, PDF/X-4 (Illustrator engine). Then the saved PDF is rendered by a different program (macOS or Ghostscript) and compared with the master; over ~3% difference is a PROBLEM (exit code 1). Skipped with bleed.
- **Gradient/pattern strokes** stay live because Outline Stroke destroys the gradient.
- **Live effects** (shadows, blurs) become 300 ppi images.
- Mac asks once to let the script control Illustrator (System Settings > Privacy & Security > Automation).

## Honest limits
- Tested on macOS + Illustrator 2027. The Windows runner (COM via `cscript`) and the Inkscape + Ghostscript engine are written but **not tested on a real Windows machine or without Illustrator**: say so if a run fails there, and keep the printer-facing claims modest.
- External linked images inside an SVG were mispositioned by Illustrator in testing (about 2x); prefer embedded images and always compare the preview.
- Upscaling: both the smooth path and Real-ESRGAN (macOS, installed with `setup --upscaler --yes`) are now tested; `--upscale-images` works for SVG sources only. The 1:10 route for pages over 5 m is tested (24 in wide model of a 20 ft hoarding, 4 ratios). Known failure: a very large enlargement (~7x, ~12,000 px wide) gave a blank Illustrator PDF with the render check at 97% different. Keep embedded pictures to about 7,200 px across and always check the preview and the render-check percentage.
- Multi-artboard files: only single-artboard tested for sizing; only artboard 1 is previewed.
- No cut lines, crop marks, or dielines (use stall-cutout-export for cut-outs). No Pantone lookup. No design layout.
- Fonts come from Google Fonts (open licences). Commercial fonts (Gotham, Helvetica...) are never downloaded from elsewhere; the free match is a look-alike, not the same font.

## Stall / multi-panel jobs built from scratch (field notes)
- When the user wants "each piece separate and the right size" for a stall, write one SVG per panel in **mm units** (`width`/`height`/`viewBox` all in mm, font sizes in mm), include bleed in the canvas (25 mm each side is a safe default; confirm with the printer), then build each with `VP build panel.svg --width <canvas>mm --viewing banner --upscale-images --upscaler esrgan --auto-fonts --name "<n> <W>x<H>mm" --out "<folder>"`. `banner` (100 ppi) suits a stall read from 1 to 3 m.
- Use the real render as the hero picture (let `--upscale-images` enlarge it), not an AI redraw. A dark logo PNG can be recoloured cream by filling its alpha channel; fine if it is about 3000 px wide and printed under ~1 m.
- Plain rectangles need no cut file. Strokes are expanded in the PDF, so a live CutContour line would be lost: make a separate cut-line PDF for shaped cut-outs (see stall-cutout-export).
- Make neighbouring panels join cleanly (matching gradient ends where two banners meet), then render a contact sheet of every `_Preview.jpg` and add a one-page size guide: elevation diagram plus a table of finished and bleed sizes.
