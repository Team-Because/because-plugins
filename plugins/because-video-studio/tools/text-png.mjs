// Words as transparent PNGs, drawn by the studio's own Chromium, so Hindi and Gujarati are shaped correctly on Mac and
// Windows (Pillow cannot shape them on every machine).
//
//   node tools/text-png.mjs <jobs.json>
//
// jobs.json: { font: "<brand font file or null>", jobs: [{ out, text, w, h, size, style, color, bg, accent, top }] }
//   style  pill (dark words on a white box) | bold (white words, black outline) | card (words on a full colour)
//   top    distance from the top in px; left out: centred in the picture
// A line too wide for 930 px is made smaller, or wrapped when the style is bold or card.
import { launch } from './film-page.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS = dirname(fileURLToPath(import.meta.url));
const face = (name, file) => (file && existsSync(file) ? `@font-face{font-family:${name};src:url(data:font/ttf;base64,${readFileSync(file).toString('base64')});font-weight:100 900}` : '');
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const { font, jobs } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const css = `${face('Brand', font)}${face('Studio', join(TOOLS, 'edit', 'fonts', 'Inter.ttf'))}${face('Deva', join(TOOLS, '..', 'library', 'fonts', 'mukta', 'Mukta-ExtraBold.ttf'))}
*{margin:0;box-sizing:border-box}html,body{background:transparent}
#b{display:flex;flex-direction:column;align-items:center;width:100vw;height:100vh;justify-content:center}
#t{font-family:Brand,Studio,Deva,"Gujarati Sangam MN","Nirmala UI","Noto Sans Gujarati","Noto Sans Devanagari",sans-serif;font-weight:800;text-align:center;line-height:1.25}
.pill{white-space:nowrap;border-radius:18px;padding:16px 32px}
.bold{max-width:930px;-webkit-text-stroke:8px #000;paint-order:stroke fill}
.card{max-width:864px}`;

const browser = await launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style><div id="b"><div id="t"></div></div>`);
  for (const j of jobs) {
    await page.setViewportSize({ width: j.w, height: j.h });
    await page.evaluate(async (j) => {
      const b = document.getElementById('b'), t = document.getElementById('t');
      t.className = j.style; t.innerHTML = j.html; let size = j.size;
      const pill = j.style === 'pill';
      Object.assign(t.style, { fontSize: size + 'px', color: j.color ?? (pill ? '#111' : '#fff'), background: pill ? j.bg ?? '#fff' : 'transparent' });
      b.style.background = j.style === 'card' ? j.bg ?? '#111' : 'transparent';
      b.style.justifyContent = j.top === undefined ? 'center' : 'flex-start'; b.style.paddingTop = (j.top ?? 0) + 'px';
      await document.fonts.load(`800 ${size}px Brand`, j.text).catch(() => {}); await document.fonts.ready;
      while (t.offsetWidth > 930 && size > 24) { size -= 2; t.style.fontSize = size + 'px'; }
    }, { ...j, html: esc(j.text) });
    await page.screenshot({ path: j.out, omitBackground: true });
  }
} finally { await browser.close(); }
