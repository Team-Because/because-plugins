// A page and the files beside it as one HTML file (pictures, clips and sound inside it), and a picture of the whole page.
// For places where a person gets files one by one, such as a chat (the avatar-reel storyboard in a cloud session).
//   node tools/one-file.mjs <page.html> <out.html> [<out.jpg>]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './film-page.mjs';

const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
const [page, out, jpg] = process.argv.slice(2).map((p) => resolve(p));
const dir = dirname(page);
const html = readFileSync(page, 'utf8').replace(/\b(src|poster)="([^":/\\]+)"/g, (all, k, f) => {
  const t = TYPES[extname(f).toLowerCase()], p = join(dir, f);
  return t && existsSync(p) ? `${k}="data:${t};base64,${readFileSync(p).toString('base64')}"` : all;
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
if (jpg) {
  const browser = await launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
    await p.goto(pathToFileURL(page).href);                    // the posters stand in for the clips
    await p.waitForTimeout(800);
    await p.screenshot({ path: jpg, fullPage: true, type: 'jpeg', quality: 82 });
  } finally { await browser.close(); }
}
console.log(`one file: ${out}${jpg ? `\npicture: ${jpg}` : ''}`);
