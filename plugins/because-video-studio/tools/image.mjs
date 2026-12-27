// Images for posts, carousels, stories and banners, made with the person's own subscription: ChatGPT through the Codex CLI,
// Grok through the Grok CLI, or both (no API key: each signs in once, see the setup skill). Two steps:
//
//   node tools/image.mjs make   --out <dir> --size 1x1|4x5|9x16|16x9 [--n 3] (--prompt "..." | --prompt-file p.txt)
//                               [--ref a.png,b.png] [--name option] [--engine auto|codex|grok]
//     Asks for n pictures in parallel (about a minute each) and saves <dir>/<name>-1.png ... With both set up (auto), the
//     options alternate between Codex and Grok, and one that fails is tried once on the other. The picture carries no
//     words and no logo: image models bend letters and logos, so those go on in the next step, exact, from the brand kit.
//
//   node tools/image.mjs finish <picture.png> --size 4x5 --out final.png [--logo logo.png] [--corner tl|tr|bl|br]
//                               [--headline "..."] [--sub "..."] [--font "Inter"] [--font-file f.ttf] [--color #fff]
//                               [--plate #000000aa] [--align top|bottom]
//     Crops the picture to the exact size and puts the real logo and the words on top in the brand's font and colour.
//
// CODEX and GROK override the commands (tests use stand-ins).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync, statSync, copyFileSync, rmSync } from 'node:fs';
import { resolve, join, dirname, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';

export const SIZES = { '1x1': [1080, 1080], '4x5': [1080, 1350], '9x16': [1080, 1920], '16x9': [1920, 1080] };
const ASPECT = { '1x1': 'square, 1:1', '4x5': 'portrait, 4:5', '9x16': 'tall portrait, 9:16', '16x9': 'wide landscape, 16:9' };

const BRIEF = (prompt, size) => [prompt.trim(), `Format: ${ASPECT[size]}.`,
  'Leave out all text, letters, numbers, watermarks and logos: they are added later. Keep the space where a headline would sit calm.'];

export function codexPrompt(prompt, size, file) {
  return ['Generate one image with your image generation tool.', ...BRIEF(prompt, size),
    `Save the image in the current folder as ${file} and reply with only the file name.`].join('\n');
}

// Grok's image tool picks its own folder, so it is asked for the full path and the file is copied from there
export function grokPrompt(prompt, size, file, refs = []) {
  return ['Generate one image with your image generation tool (GenerateImage).', ...BRIEF(prompt, size),
    `Use the nearest aspect ratio the tool offers and the file name ${file}.`,
    ...(refs.length ? [`Pass these files as reference_image_paths: ${refs.join(', ')}`] : []),
    'Reply with only the full path of the saved file. If no image was made, say why in one line.'].join('\n');
}

// Both CLIs are always started without a shell, so nothing in a prompt or a folder name can run as a command. On Windows npm
// installs a .cmd shim, which only starts through cmd.exe: run the script behind it with node instead.
const NPM_SCRIPT = { codex: ['@openai', 'codex', 'bin', 'codex.js'] };
export function engineCommand(engine) {
  const set = process.env[engine.toUpperCase()];
  if (set) return /\.[cm]?js$/.test(set) ? [process.execPath, [set]] : [set, []];
  if (process.platform !== 'win32') {
    const own = join(homedir(), '.grok', 'bin', 'grok');   // Grok's installer folder, not always on the PATH yet
    return [engine === 'grok' && existsSync(own) ? own : engine, []];
  }
  for (const path of (spawnSync('where', [engine], { encoding: 'utf8' }).stdout || '').split(/\r?\n/).filter(Boolean)) {
    if (/\.exe$/i.test(path)) return [path, []];
    const js = NPM_SCRIPT[engine] && join(dirname(path), 'node_modules', ...NPM_SCRIPT[engine]);
    if (js && existsSync(js)) return [process.execPath, [js]];
  }
  const own = join(homedir(), '.grok', 'bin', 'grok.exe');
  return [engine === 'grok' && existsSync(own) ? own : `${engine}.exe`, []];
}

// Grok is an agent, so it gets the image tool and reading, nothing else: no shell, no connectors, no web, no memory
export const GROK_ARGS = ['-p', '--output-format', 'plain', '--no-memory', '--no-subagents', '--disable-web-search',
  '--sandbox', 'workspace', '--tools', 'GenerateImage,Read', '--always-approve', '--deny', 'Bash(*)', '--deny', 'MCPTool(*)'];

// The prompt always goes in on stdin, never on the command line
function runCli(engine, dir, prompt, refs) {
  const [cmd, pre] = engineCommand(engine);
  const a = engine === 'grok' ? [...pre, ...GROK_ARGS]
    : [...pre, 'exec', '--skip-git-repo-check', '-s', 'workspace-write', '-C', dir, ...refs.flatMap((r) => ['-i', r]), '-'];
  return new Promise((done) => {
    const p = spawn(cmd, a, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    p.stdin.on('error', () => {});
    p.stdin.end(prompt);
    let log = '';
    p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d));
    const timer = setTimeout(() => p.kill(), 6 * 60 * 1000);
    p.on('error', (e) => { clearTimeout(timer); done({ code: -1, log: String(e) }); });
    p.on('close', (code) => { clearTimeout(timer); done({ code, log }); });
    // A helper left running can hold the output open, so "close" never comes: move on shortly after the program ends
    p.on('exit', (code) => setTimeout(() => { p.stdout.destroy(); p.stderr.destroy(); clearTimeout(timer); done({ code, log }); }, 3000).unref());
  });
}

const fresh = (f, since) => existsSync(f) && statSync(f).size > 1000 && statSync(f).mtimeMs >= since - 2000;

// The picture Grok named in its reply: a new image file (never one of the references), brought over as the PNG asked for
function collect(log, path, refs, since) {
  const found = (log.match(/(?:[A-Za-z]:[\\/]|\/)[^\n\r`"'<>|*?]*?\.(?:png|jpe?g|webp)/gi) || [])
    .map((f) => resolve(f)).filter((f) => !refs.includes(f) && fresh(f, since)).pop();
  if (!found || found === path) return;
  if (/\.png$/i.test(found) || spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', found, path]).status !== 0) copyFileSync(found, path);
}

const NAME = { codex: 'Codex', grok: 'Grok' };
function explain(engine, log) {
  const n = NAME[engine], pick = engine === 'codex' ? 'Images with ChatGPT' : 'Images with Grok';
  if (/ENOENT|not recognized|command not found/i.test(log)) return `${n} is not installed on this computer: run the setup skill and pick "${pick}".`;
  if (/usage limit|rate limit|quota|\b429\b/i.test(log)) return `The ${n} plan has hit its image limit for now: try again later.`;
  if (engine === 'grok' && /not available for this account|access required|paid plan|failed to generate image|image generation failed/i.test(log))
    return 'Grok did not make the picture. Pictures need a paid Grok plan: run `grok usage` to see which plan this sign-in is on.';
  if (/log ?in\b|logged in|\bauth\b|unauthori[sz]ed|\b401\b/i.test(log)) return `${n} is not signed in: run \`${engine} login\` and finish the sign-in in the browser.`;
  return `${n} did not save a picture. The last lines it printed:\n` + log.trim().split('\n').slice(-6).join('\n');
}

// auto: whatever setup switched on, Codex first; Codex alone when nothing is recorded
export function engines(choice, config) {
  if (choice === 'codex' || choice === 'grok') return [choice];
  if (choice !== 'auto') throw new Error('--engine must be auto, codex or grok');
  const on = ['codex', 'grok'].filter((e) => config[e] === true);
  return on.length ? on : ['codex'];
}
function studioConfig() {
  try { return JSON.parse(readFileSync(join(homedir(), '.because-video-studio', 'config.json'), 'utf8')); } catch { return {}; }
}

async function picture(engine, out, file, prompt, size, refs) {
  const path = join(out, file), since = Date.now();
  rmSync(path, { force: true });   // an older picture with this name must not count as this one
  const r = await runCli(engine, out, engine === 'grok' ? grokPrompt(prompt, size, file, refs) : codexPrompt(prompt, size, file), refs);
  if (engine === 'grok') collect(r.log, path, refs, since);
  const made = fresh(path, since);
  return { file: path, engine, made, secs: Math.round((Date.now() - since) / 1000), why: made ? '' : explain(engine, r.log) };
}

async function make(args, opt) {
  const size = opt('size', '1x1');
  if (!SIZES[size]) throw new Error(`--size must be one of ${Object.keys(SIZES).join(', ')}`);
  const out = resolve(opt('out', '.')); mkdirSync(out, { recursive: true });
  const prompt = opt('prompt') ?? (opt('prompt-file') ? readFileSync(opt('prompt-file'), 'utf8') : null);
  if (!prompt) throw new Error('give --prompt "..." or --prompt-file p.txt');
  const n = Math.min(4, Math.max(1, +opt('n', 3))), name = opt('name', 'option');
  const refs = (opt('ref') ?? '').split(',').filter(Boolean).map((r) => resolve(r));
  for (const r of refs) if (!existsSync(r)) throw new Error(`reference not found: ${r}`);
  const use = engines(opt('engine', 'auto'), studioConfig());
  console.log(`asking ${use.map((e) => NAME[e]).join(' and ')} for ${n} picture(s), ${size}, about a minute each, in parallel...`);
  const results = await Promise.all(Array.from({ length: n }, async (_, i) => {
    const file = `${name}-${i + 1}.png`, first = use[i % use.length], other = use.find((e) => e !== first);
    const r = await picture(first, out, file, prompt, size, refs);
    if (r.made || !other) return r;
    console.log(`     ${file}: ${r.why.split('\n')[0]} Trying ${NAME[other]}.`);
    return picture(other, out, file, prompt, size, refs);
  }));
  for (const r of results) console.log(r.made ? `OK   ${r.file} (${NAME[r.engine]}, ${r.secs} s)` : `FAIL ${r.file}: ${r.why}`);
  if (!results.some((r) => r.made)) process.exit(1);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dataUri = (f) => `data:image/${extname(f).slice(1).replace('jpg', 'jpeg').replace('svg', 'svg+xml')};base64,${readFileSync(f).toString('base64')}`;

export function finishHtml({ picture, size, logo, corner = 'tr', headline, sub, font = 'Inter', fontFile, color = '#ffffff', plate, align = 'bottom' }) {
  const [W, H] = SIZES[size], pad = Math.round(W * 0.06), logoH = Math.round(H * 0.07);
  const [v, h] = [corner[0] === 't' ? 'top' : 'bottom', corner[1] === 'l' ? 'left' : 'right'];
  const face = fontFile ? `@font-face{font-family:"Brand";src:url(${dataUri(fontFile)})}` : '';
  const family = fontFile ? '"Brand"' : `"${font}"`;
  const shade = plate ? `background:${plate};padding:${Math.round(pad * 0.6)}px;border-radius:${Math.round(pad * 0.3)}px;`
    : 'text-shadow:0 2px 18px rgba(0,0,0,.45);';
  return `<!doctype html><html><head><meta charset="utf-8"><style>${face}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:#000 url(${dataUri(picture)}) center/cover no-repeat;font-family:${family},system-ui,sans-serif;color:${color}}
.logo{position:absolute;${v}:${pad}px;${h}:${pad}px;height:${logoH}px;max-width:${Math.round(W * 0.35)}px;object-fit:contain}
.words{position:absolute;left:${pad}px;right:${pad}px;${align}:${pad + (corner[0] === align[0] && logo ? logoH + pad / 2 : 0)}px;${shade}}
h1{font-size:${Math.round(W * 0.075)}px;line-height:1.05;font-weight:700;letter-spacing:-.01em}
p{font-size:${Math.round(W * 0.034)}px;line-height:1.3;margin-top:${Math.round(pad * 0.35)}px}
</style></head><body>${logo ? `<img class="logo" src="${dataUri(logo)}">` : ''}${headline || sub ? `<div class="words">${headline ? `<h1>${esc(headline)}</h1>` : ''}${sub ? `<p>${esc(sub)}</p>` : ''}</div>` : ''}</body></html>`;
}

async function finish(args, opt) {
  const picture = resolve(args[1] ?? ''), size = opt('size', '1x1');
  if (!existsSync(picture)) throw new Error(`picture not found: ${picture}`);
  if (!SIZES[size]) throw new Error(`--size must be one of ${Object.keys(SIZES).join(', ')}`);
  const out = resolve(opt('out', picture.replace(/\.png$/i, `-${size}.png`)));
  const logo = opt('logo') && resolve(opt('logo')), fontFile = opt('font-file') && resolve(opt('font-file'));
  for (const f of [logo, fontFile]) if (f && !existsSync(f)) throw new Error(`file not found: ${f}`);
  const html = finishHtml({ picture, size, logo, corner: opt('corner', 'tr'), headline: opt('headline'), sub: opt('sub'),
    font: opt('font', 'Inter'), fontFile, color: opt('color', '#ffffff'), plate: opt('plate'), align: opt('align', 'bottom') });
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const [W, H] = SIZES[size];
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  await p.setContent(html, { waitUntil: 'load' });   // every file is inlined, so nothing is read from disk
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out, clip: { x: 0, y: 0, width: W, height: H } });
  await browser.close();
  console.log(`OK   ${out} (${W}x${H})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const job = { make, finish }[args[0]];
  if (!job) { console.error('usage: node tools/image.mjs make --out <dir> --size 4x5 --prompt "..." | finish <picture.png> --size 4x5 --out final.png'); process.exit(1); }
  job(args, opt).catch((e) => { console.error(`FAIL ${e.message}`); process.exit(1); });
}
