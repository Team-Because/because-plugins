#!/usr/bin/env node
// The studio inside a Claude cloud session (Ubuntu, root, a fresh machine each time): only what an avatar reel needs.
//   node cloud-setup.mjs [--workspace <dir>] [--check-hosts <url or host>,...]
// The machine already has Node, uv, Chrome and usually ffmpeg. This adds the studio files, Playwright without its own browser (it drives
// the machine's Chrome: the browser download is blocked there), a small Python environment and the real-instrument music
// engine from Ubuntu's own packages. No Whisper (its model site is blocked; the word times come from ElevenLabs) and no
// Codex (it is signed in on a person's own computer). Safe to repeat: a finished part is skipped.
// --check-hosts asks each website once, so a blocked one is known before anyone waits. Exit 1 = something is missing.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

if (process.env.CLAUDE_CODE_REMOTE !== 'true') {
  console.log('  FAIL this is not a Claude cloud session: on a computer use scripts/setup.mjs (the setup skill)');
  process.exit(1);
}
const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const WS = resolve(opt('workspace') ?? join(homedir(), 'because-studio'));
const VERSION = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version;
const PY = join(WS, '.venv', 'bin', 'python');
const t0 = Date.now(), fails = [];
const ok = (t) => console.log(`  OK   ${t}`);
const warn = (t) => console.log(`  WARN ${t}`);
const bad = (t) => { fails.push(t); console.log(`  FAIL ${t}`); };
const run = (cmd, a, o = {}) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 26, ...o });
const has = (cmd) => run('which', [cmd]).status === 0;
const tail = (r) => `${r.stderr || r.stdout || r.error?.message || ''}`.trim().split('\n').slice(-2).join(' ').slice(0, 300);

// ---- studio files (clients/ is never touched)
mkdirSync(join(WS, 'clients'), { recursive: true });
for (const p of ['tools', 'templates', 'library', 'prompts', 'studio', 'voice', 'vox', 'package.json']) {
  const src = join(PLUGIN, p), dst = join(WS, p);
  if (!existsSync(src)) continue;
  if (p !== 'package.json') rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true });
}
ok(`studio files ${VERSION} in ${WS}`);

// ---- Ubuntu packages: ffmpeg when missing, the music engine, letters for Gujarati and Hindi
const SF2 = join(WS, 'soundfont', 'MuseScore_General.sf2');
const need = [...(has('ffmpeg') && has('ffprobe') ? [] : ['ffmpeg']), ...(has('fluidsynth') && existsSync(SF2) ? [] : ['fluidsynth', 'musescore-general-soundfont-lossless']),
  ...(/Gujarati/.test(run('fc-list', []).stdout ?? '') ? [] : ['fonts-noto-core'])];
if (need.length) {
  const env = { ...process.env, DEBIAN_FRONTEND: 'noninteractive' };
  run('apt-get', ['update', '-qq'], { env });
  // one by one: a package that is missing one day never takes ffmpeg down with it
  for (const p of need) { const r = run('apt-get', ['install', '-y', '-qq', '--no-install-recommends', p], { env }); if (r.status !== 0) warn(`${p} did not install: ${tail(r)}`); }
}
// Not root (HeyGen's sandbox): the letters for Hindi and Gujarati straight from Google's open font files, else they show as boxes.
if (!/Gujarati/.test(run('fc-list', []).stdout ?? '')) {
  const dir = join(homedir(), '.fonts'); mkdirSync(dir, { recursive: true });
  for (const [d, f] of [['notosansdevanagari', 'NotoSansDevanagari'], ['notosansgujarati', 'NotoSansGujarati']])
    run('curl', ['-sSfL', '-m', '60', '-o', join(dir, `${f}.ttf`), `https://raw.githubusercontent.com/google/fonts/main/ofl/${d}/${f}%5Bwdth%2Cwght%5D.ttf`]);
  run('fc-cache', ['-f']);
}
/Gujarati/.test(run('fc-list', []).stdout ?? '') ? ok('Hindi and Gujarati letters') : warn('no Hindi or Gujarati letters on this machine: they show as boxes');
has('ffmpeg') && has('ffprobe') ? ok('ffmpeg') : bad('ffmpeg is missing');
if (!existsSync(SF2)) {
  const list = (run('dpkg', ['-L', 'musescore-general-soundfont-lossless']).stdout ?? '').split('\n').filter((f) => /\.sf2$/i.test(f) && existsSync(f));
  const f = list.sort((a, b) => statSync(b).size - statSync(a).size)[0];
  if (f) { mkdirSync(dirname(SF2), { recursive: true }); symlinkSync(f, SF2); }
}

// ---- Playwright, driving the Chrome that is already here
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
if (!existsSync(join(WS, 'node_modules', 'playwright'))) {
  const r = run('npm', ['install', '--no-audit', '--no-fund', '--offline=false', '--prefer-online'], { cwd: WS, env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' } });
  if (r.status !== 0) warn(`npm: ${tail(r)}`);
}
existsSync(join(WS, 'node_modules', 'playwright')) && existsSync(CHROME) ? ok(`Chrome (${CHROME})`) : bad(`Playwright or Chrome is missing (${CHROME})`);

// ---- Python
if (!existsSync(PY)) run('uv', ['venv', '-q', '-p', '3.12', join(WS, '.venv')]);
if (!existsSync(PY)) run('uv', ['venv', '-q', join(WS, '.venv')]);          // whatever Python is here, when 3.12 cannot be fetched
const pip = existsSync(PY) ? run('uv', ['pip', 'install', '-q', '--python', PY, '-r', join(PLUGIN, 'requirements', 'cloud.txt')]) : { status: 1, stderr: 'no Python environment' };
run(PY, ['-c', 'import numpy, scipy, soundfile, PIL, cv2']).status === 0 ? ok('Python tools') : bad(`Python tools: ${tail(pip)}`);

const music = run(PY, ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(join(WS, 'vox'))})\nfrom score import check_soundfont, _fluidsynth\nimport pretty_midi, pedalboard\ncheck_soundfont(); _fluidsynth()`]);
music.status === 0 ? ok('music engine (real instruments)') : warn(`music falls back to the simpler built-in score: ${tail(music)}`);

const CONFIG = join(homedir(), '.because-video-studio', 'config.json');
mkdirSync(dirname(CONFIG), { recursive: true });
writeFileSync(CONFIG, JSON.stringify({ workspace: WS, cloud: true, music: music.status === 0, codex: false, grok: false, connectors: [], setup_version: VERSION, plugin_root: PLUGIN, os: 'linux', done: !fails.length }, null, 2));

// ---- websites the reel downloads from
const blocked = [];
for (const x of (opt('check-hosts') ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
  let host; try { host = new URL(/^https:\/\//.test(x) ? x : `https://${x}`).host; } catch { warn(`not a website: ${x.slice(0, 80)}`); continue; }
  // any answer from the site itself means it is reachable; the cloud's own proxy refuses the connection (curl: no status)
  const r = run('curl', ['-sS', '-m', '20', '-o', '/dev/null', '-w', '%{http_code}', `https://${host}/`]);
  if (/^[1-5]\d\d$/.test((r.stdout ?? '').trim())) ok(`reaches ${host}`);
  else { blocked.push(host); bad(`cannot reach ${host}: ${tail({ stderr: r.stderr })}`); }
}
if (blocked.length) console.log(`\nALLOW THESE WEBSITES (once, for this cloud environment): ${blocked.join(', ')}\n`
  + '  Session title > ... > Edit environment > Network access > Limited > Allowed domains, one per line; keep "Allow package managers" on.');
console.log(`\n${fails.length ? `NOT READY: ${fails.length} problem(s)` : 'READY'} in ${Math.round((Date.now() - t0) / 1000)} s. Workspace: ${WS}`);
process.exit(fails.length ? 1 : 0);
