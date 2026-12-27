// Music for an avatar reel, chosen without asking anyone (tools/avatar-reel.mjs music and cut use this). In this order:
//   1. the file a person supplied            node tools/avatar-reel.mjs music <video> <file>
//   2. a licensed track the studio already has, listed in clients/<client>/music/tracks.json or music/tracks.json:
//      [{"file": "calm.mp3", "licence": "Artlist, invoice 12", "for": ["school", "news"]}]; no licence written = never used
//   3. an original instrumental from Codex Sound, on the person's own ChatGPT plan (paid, Go or above); 180 s at most
//   4. the studio's own engine on this computer (tools/music.py)
//   5. no music, said plainly.
// The Codex request says what kind of page it is, the mood, the tempo and the exact timing. It never holds the script, the
// page's name or anything from the brief word for word, and never an artist, a band or a song.
// A block by Sound's safety check is final for that reel: it is never retried or reworded. A track that was made but not
// saved is fetched again from the same Codex session, never made twice.
//
// <video>/music/music.json keeps the choice, <video>/out/music.txt tells the editor where the track came from.
// CODEX overrides the codex command (tests use a stand-in).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join, resolve, extname, basename, relative, isAbsolute } from 'node:path';
import { STUDIO, PY, CLOUD } from './paths.mjs';
import { engineCommand } from './image.mjs';

export const MAX_SECONDS = 180;
const AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
const readJson = (p, d) => { try { return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return d; } };
const r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- what the reel needs
// Checked in this order, so sad news about a school is serious first.
const KINDS = [
  ['serious', 'serious news', /\b(died|dies|death|killed|accident|crash|fraud|scam|flood|earthquake|police|arrest\w*|court|protest\w*|attack\w*|injur\w*|suicide|murder)\b|मौत|हादस|दुर्घटना|धोखाधड़ी|પોલીસ|મોત|અકસ્માત|છેતરપિંડી/i,
    'serious, restrained and respectful', 76, ['soft sustained strings', 'sparse felt piano', 'low warm pad']],
  ['festive', 'festive', /\b(christmas|diwali|navratri|garba|holi|eid|uttarayan|new year|festivals?|festive)\b|दिवाली|दीवाली|नवरात्रि|होली|દિવાળી|નવરાત્રી|ઉત્તરાયણ/i,
    'bright, warm and celebratory', 108, ['felt piano', 'plucked strings', 'light hand percussion', 'soft bells']],
  ['property', 'property', /\b(property|real estate|apartments?|flats?|villas?|bhk|homes? for|township|plots?|sq\.? ?ft)\b|प्रॉपर्टी|फ्लैट|પ્રોપર્ટી|ફ્લેટ/i,
    'calm, confident and premium', 92, ['felt piano', 'warm strings', 'soft deep pulse']],
  ['school', 'school and parenting', /\b(schools?|students?|kids|children|toddlers?|preschools?|teachers?|parents?|class(?:es|rooms?)?|college)\b|स्कूल|बच्च|टीचर|સ્કૂલ|શાળા|બાળક/i,
    'warm, hopeful and gently curious', 100, ['felt piano', 'light plucked strings', 'soft brushed percussion']],
  ['podcast', 'podcast', /\bpodcasts?\b|पॉडकास्ट|પોડકાસ્ટ/i,
    'relaxed, thoughtful and friendly', 88, ['warm electric piano', 'soft bass', 'light brushed drums']],
];
const PLAIN = ['news', 'local news', null, 'curious, positive and steady', 100, ['felt piano', 'light plucked strings', 'soft pulse']];

// `hint`: B1's mood words for the story type. `over`: what was set from the approved script (music <video> --mood ...), which
// wins; so does a serious story, because a hint like "cheerful" only knows the type of post.
export function musicBrief(sb, over = {}, hint = '') {
  const text = [sb.page, sb.angle, ...(sb.beats ?? []).map((b) => b.says)].join(' ');
  const [kind, label, , mood, tempo, instruments] = KINDS.find((k) => k[2].test(text)) ?? PLAIN;
  if (hint && kind !== 'serious') try {
    const m = safeWords(hint).slice(0, 60);
    over = { mood: m, ...(/energetic|driving|lively|upbeat|fast|exciting/i.test(m) ? { tempo: 112 } : /calm|soft|gentle|reflective|serious|slow|sombre/i.test(m) ? { tempo: 84 } : {}), ...over };
  } catch { /* not plain mood words: the script decides */ }
  return { kind, page_type: `${label} ${sb.layout === 'split' ? 'news reel' : 'reel'}`.replace('news news', 'news'), mood, tempo, instruments, ...over };
}

// Words a person or Claude adds to the request. An artist, a band or a song is never part of it.
export function safeWords(text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (/\b(in the style of|style of|sounds? like|similar to|inspired by|reminiscent of|cover of|remix|theme (?:from|of)|à la|as made by|by the band|song|vocals?|sing(?:er|ing)?|lyrics)\b|@|https?:/i.test(t))
    throw new Error(`describe the mood and the instruments only ("${t.slice(0, 80)}"): no artist, band, song, singing or link`);
  return t.slice(0, 160);
}

// cues: { end, hook_end, card_at } in seconds, from tools/avatar-media.py cues.
export function soundRequest(b, cues) {
  const end = Math.ceil(cues.end * 10 - 1e-6) / 10, hook = r1(Math.min(Math.max(cues.hook_end ?? 3, 1), end / 2));
  const card = r1(Math.min(Math.max(cues.card_at ?? end - 3, hook + 1), end - 0.5));
  return [
    `An original instrumental background track, exactly ${end} seconds long, for a short ${b.page_type} in which one person speaks the whole time.`,
    `Mood: ${b.mood}. Tempo: about ${b.tempo} BPM, steady. Instruments: ${b.instruments.join(', ')}.`,
    `0 to ${hook} s: a light, sparse opening that leaves the first spoken line completely clear.`,
    `${hook} to ${card} s: the same idea grows a little and stays even, with no drops, no sudden hits and no solo melody on top. It keeps playing at the same level all the way to ${card} s: no early fade, no early ending.`,
    `${card} to ${end} s: one warm final chord starts at ${card} s, clearly heard under a logo card, and rings out naturally until ${end} s.`,
    'Leave room for speech: keep the middle frequencies thin, soft highs, gentle low end, low dynamics throughout.',
    'Instrumental only: no singing, no voices, no spoken words, no humming, no crowd. Do not imitate any artist, band or existing song.',
  ].join('\n');
}

export function codexMessage(request, seconds, name) {
  return [
    'Use the Sound plugin (its generate-audio skill) for one job: one new instrumental clip. Submit it exactly once.',
    `seconds: ${seconds}`,
    'caption.description:', '"""', request, '"""',
    `Save the original WAV in the current folder as ${name}.wav and its .dat as ${name}.dat. No MP3 and no player are needed.`,
    'If saving fails, call get_audio_result with the same task ID for a fresh link and save again. Never generate a second clip to recover a file.',
    'If Sound blocks the request, stop: do not retry it or reword it. If Sound is not available here, stop: do not compose, synthesise or download any other audio.',
    'Do nothing else. ' + REPLY,
  ].join('\n');
}
const REPLY = 'Reply with JSON only: status is "saved" (the WAV is in the folder), "unsaved" (made or still pending, but not in the folder), "blocked" (stopped by the safety check), "unavailable" (no Sound tools here, or not on this plan), "limit" (usage limit reached) or "failed"; file is the WAV\'s file name or an empty string.';
const recoverMessage = (name) => [
  'The clip you already submitted in this session is not in the folder. Call get_audio_result with that same task ID for a fresh link',
  `and save the original WAV in the current folder as ${name}.wav (and its .dat as ${name}.dat). Never call generate_audio or extend_audio.`, REPLY].join('\n');
const SCHEMA = { type: 'object', properties: { status: { type: 'string', enum: ['saved', 'unsaved', 'blocked', 'unavailable', 'limit', 'failed'] }, file: { type: 'string' } }, required: ['status', 'file'], additionalProperties: false };

const WHY = {
  cloud: 'Codex Sound runs on a person\'s own computer, not in a cloud session',
  missing: 'Codex is not installed on this computer (the setup skill adds it)',
  'signed-out': 'Codex is not signed in with ChatGPT (run codex login)',
  unavailable: 'Sound is not available in this Codex: it needs a paid ChatGPT plan, Go or above',
  limit: 'the ChatGPT plan has reached its usage limit for now',
  blocked: 'Sound\'s safety check blocked the request, so it was not tried again',
  unsaved: 'Codex made or started the track but the file could not be saved',
  failed: 'Codex could not make the track',
};

// ---------------------------------------------------------------- running Codex
function codex(args, input, cwd, minutes) {
  const [cmd, pre] = engineCommand('codex');
  return new Promise((done) => {
    const p = spawn(cmd, [...pre, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => {
      late = true;                                              // on Windows the real Codex is a child of the npm script
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); else p.kill();
    }, minutes * 60000);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.stdin.on('error', () => {}); p.stdin.end(input);
    p.on('error', (e) => { clearTimeout(timer); done({ code: -1, gone: e.code === 'ENOENT', out, err: String(e), late }); });
    p.on('close', (code) => { clearTimeout(timer); done({ code, out, err, late }); });
  });
}

// What one run says about itself. Only Codex's own error events count: the rest of the log quotes Sound's manual, which
// is full of words like "blocked" and "rate limited".
export function readRun(r, last) {
  let session = null, submitted = false; const errors = [];
  for (const l of r.out.split('\n')) {
    let e; try { e = JSON.parse(l); } catch { continue; }
    if (e.type === 'thread.started') session = e.thread_id ?? null;
    if (e.type === 'error') errors.push(e.message ?? '');
    if (e.type === 'turn.failed') errors.push(e.error?.message ?? '');
    if (e.item?.type === 'mcp_tool_call' && /generate_audio/.test(e.item.tool ?? '')) submitted = true;
  }
  if (r.gone) return { status: 'missing', session, submitted };
  const said = (() => { try { return JSON.parse(String(last ?? '').replace(/^\s*```(?:json)?|```\s*$/g, '')); } catch { return null; } })();
  if (said && SCHEMA.properties.status.enum.includes(said.status)) return { status: said.status, file: String(said.file ?? ''), session, submitted };
  const log = errors.join('\n') + (r.code !== 0 ? '\n' + r.err : '');
  const status = submitted || r.late ? 'unsaved'
    : /usage limit|rate limit|quota|\b429\b/i.test(log) ? 'limit'
    : /not logged in|log ?in|unauthori[sz]ed|\b401\b/i.test(log) ? 'signed-out' : 'failed';
  return { status, session, submitted };
}

// Seconds of real sound in a file, or 0 when it has none (not audio, or digital silence).
export function soundSeconds(file) {
  if (!existsSync(file)) return 0;
  const d = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { encoding: 'utf8' }).stdout || '{}');
  if (!d.streams?.length) return 0;
  const v = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/mean_volume: (-?[\d.]+) dB/);
  return v && +v[1] > -70 ? Math.round(+d.format.duration * 100) / 100 : 0;
}

// One track from Codex Sound. `earlier`: a session whose track was made but never saved; it is only fetched.
export async function codexTrack(dir, request, seconds, name, earlier = null) {
  const st = await codex(['login', 'status'], '', dir, 0.5), said = st.out + st.err;
  if (st.gone) return { status: 'missing' };
  if (!/logged in/i.test(said) || /not logged in|api key/i.test(said)) return { status: 'signed-out' };
  const schema = join(dir, 'reply.schema.json'), last = join(dir, 'reply.json');
  writeFileSync(schema, JSON.stringify(SCHEMA));
  const wav = join(dir, `${name}.wav`), before = new Set(readdirSync(dir));
  const run = async (args, message, minutes) => {
    rmSync(last, { force: true });
    const r = await codex([...args, '--json', '--skip-git-repo-check', '--output-schema', schema, '-o', last, '-'], message, dir, minutes);
    return readRun(r, existsSync(last) ? readFileSync(last, 'utf8') : '');
  };
  // Codex may keep Sound's own file name: any new WAV in its folder is the track
  const found = () => {
    if (!existsSync(wav)) {
      const f = readdirSync(dir).filter((x) => /\.wav$/i.test(x) && !before.has(x))[0];
      if (f) renameSync(join(dir, f), wav);
    }
    return soundSeconds(wav);
  };
  const fetchAgain = (session) => run(['exec', 'resume', session, '-c', 'sandbox_mode="workspace-write"'], recoverMessage(name), 10);
  let r = earlier ? await fetchAgain(earlier) : await run(['exec', '-s', 'workspace-write', '-C', dir], codexMessage(request, seconds, name), 20);
  r.session ??= earlier;
  let got = found();
  if (!got && !earlier && r.session && ['saved', 'unsaved'].includes(r.status)) {
    const again = await fetchAgain(r.session); got = found();
    r = { ...again, session: r.session, status: again.status === 'blocked' ? 'blocked' : 'unsaved' };
  }
  if (got) return { status: 'saved', file: wav, seconds: got, session: r.session };
  return { status: r.status === 'saved' ? 'unsaved' : r.status, session: r.session };
}

// ---------------------------------------------------------------- the other sources
export function libraryTrack(client, kind, end, studio = STUDIO) {
  for (const dir of [join(studio, 'clients', client, 'music'), join(studio, 'music')]) {
    const rows = readJson(join(dir, 'tracks.json'), []);
    for (const t of Array.isArray(rows) ? rows : []) {
      const f = resolve(dir, String(t?.file ?? '')), inside = relative(dir, f);
      if (!t?.file || inside.startsWith('..') || isAbsolute(inside) || !String(t.licence ?? t.license ?? '').trim()) continue;
      if (t.instrumental === false || !(Array.isArray(t.for) && t.for.includes(kind))) continue;
      const seconds = soundSeconds(f);
      if (seconds >= end - 0.5) return { file: f, seconds, licence: String(t.licence ?? t.license).trim() };
    }
  }
  return null;
}

function localTrack(dir, b, cues) {
  const at = (s) => (Math.min(Math.max(s / cues.end, 0.02), 0.96)).toFixed(3), quiet = b.kind === 'serious';
  const hook = +at(cues.hook_end ?? 3), card = Math.max(+at(cues.card_at ?? cues.end * 0.85), hook + 0.1), mid = ((hook + card) / 2).toFixed(3);
  const r = spawnSync(PY, [join(STUDIO, 'tools', 'music.py'), dir, '--dur', cues.end.toFixed(2), '--mood', ['serious', 'school', 'festive', 'podcast'].includes(b.kind) ? 'warm' : 'keynote',
    '--sections', `0:0,${hook}:1${quiet ? '' : `,${mid}:2`},${card.toFixed(3)}:0`], { encoding: 'utf8', cwd: STUDIO });
  const f = join(dir, 'music.wav'), seconds = r.status === 0 ? soundSeconds(f) : 0;
  if (!seconds) return null;
  const dest = join(dir, 'local.wav'); renameSync(f, dest);
  return { file: dest, seconds, engine: /built-in score/.test(r.stdout) ? 'the studio\'s built-in score' : 'the studio\'s real-instrument engine' };
}

// ---------------------------------------------------------------- the choice
const dirOf = (vd) => { const d = join(vd, 'music'); mkdirSync(d, { recursive: true }); return d; };
const statePath = (vd) => join(vd, 'music', 'music.json');
export const musicState = (vd) => readJson(statePath(vd), {});
const save = (vd, s) => { dirOf(vd); writeFileSync(statePath(vd), JSON.stringify(s, null, 1)); return s; };
const rel = (p) => relative(STUDIO, p).split('\\').join('/');

export function supplyMusic(vd, file) {
  const src = resolve(STUDIO, file), ext = extname(src).toLowerCase();
  if (!existsSync(src)) throw new Error(`music file not found: ${file}`);
  if (!AUDIO.includes(ext)) throw new Error(`the music is an audio file (${AUDIO.join(', ')})`);
  const seconds = soundSeconds(src);
  if (!seconds) throw new Error('that music file has no sound');
  const dest = join(dirOf(vd), 'supplied' + ext);
  if (src !== dest) copyFileSync(src, dest);
  return save(vd, { ...musicState(vd), mode: 'file', track: { source: 'supplied', file: rel(dest), name: basename(src), seconds } });
}
export const setMode = (vd, mode) => { const s = musicState(vd); return save(vd, { ...s, mode, track: null }); };
export function setBrief(vd, over) { const s = musicState(vd); return save(vd, { ...s, brief: { ...s.brief, ...over } }); }

// The track for this reel. Never throws for a missing tool, and never asks: the worst case is no music, with the reasons.
// off: the brief clearly says no music. fresh: a person asked for another track.
export async function pickMusic(vd, sb, cues, { off = false, hint = '', fresh = false, say = console.log, local = localTrack } = {}) {
  let s = musicState(vd);
  const keep = (track) => { s = save(vd, { ...s, track }); note(vd, s); return s.track; };
  if (s.mode === 'none' || (off && !s.mode)) return keep({ source: 'none', why: [s.mode === 'none' ? 'switched off for this reel' : 'the brief says no music'] });
  if (s.mode === 'file' && s.track?.source === 'supplied') return keep(s.track);
  const t = s.track;                                            // a track already picked for this length stays
  if (!fresh && t?.file && existsSync(join(STUDIO, t.file)) && t.seconds >= cues.end - 0.5 && (t.source === 'library' || t.seconds <= cues.end + 3)) return keep(t);

  const b = musicBrief(sb, s.brief, hint), why = [], dir = dirOf(vd);
  const lib = fresh ? null : libraryTrack(sb.client, b.kind, cues.end);
  if (lib) return keep({ source: 'library', file: rel(lib.file), name: basename(lib.file), seconds: lib.seconds, licence: lib.licence });

  const seconds = Math.ceil(cues.end * 10 - 1e-6) / 10, request = soundRequest(b, cues);
  if (s.codex?.status === 'blocked') why.push(WHY.blocked);
  else if (CLOUD && !process.env.CODEX) why.push(WHY.cloud);
  else if (seconds > MAX_SECONDS) why.push(`the reel is ${seconds} s and Sound makes ${MAX_SECONDS} s at most`);
  else {
    const work = join(dir, 'codex'); mkdirSync(work, { recursive: true });
    const unsaved = s.codex?.status === 'unsaved' && s.codex.session && s.codex.request === request ? s.codex : null;
    const n = unsaved ? s.codex.n : (s.codex?.n ?? 0) + 1;
    say(unsaved ? '== music: fetching the track Codex already made' : `== music: asking Codex Sound for ${seconds} s of ${b.mood} music (a few minutes, on this ChatGPT plan)`);
    const r = await codexTrack(work, request, seconds, `track-${n}`, unsaved?.session);
    s = save(vd, { ...s, codex: { n, status: r.status, session: r.session ?? null, request } });
    if (r.status === 'saved') return keep({ source: 'codex', file: rel(r.file), seconds: r.seconds, request, made: new Date().toISOString().slice(0, 10) });
    why.push(WHY[r.status] ?? WHY.failed);
  }
  say(`   ${why.at(-1)}; using the studio's own music engine`);
  const l = local(dir, b, cues);
  if (l) return keep({ source: 'local', file: rel(l.file), seconds: l.seconds, engine: l.engine, mood: b.mood, why });
  why.push('the studio\'s own music engine did not run on this computer');
  return keep({ source: 'none', why });
}

export function musicLine(t) {
  if (!t) return 'none';
  return { supplied: `${t.name}, supplied by a person`, library: `${t.name}, from the studio's licensed tracks`, codex: `an original instrumental made with Codex Sound, ${t.seconds} s`,
    local: `made on this computer with ${t.engine}${t.why?.length ? ` (${t.why.join('; ')})` : ''}`, none: `none, the reel has no music: ${(t.why ?? []).join('; ')}` }[t.source];
}

// Beside the reel, for the editor: where the music came from, and the request that made it.
function note(vd, s) {
  const t = s.track, out = join(vd, 'out'); mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'music.txt'), [
    `Music: ${musicLine(t)}`,
    ...(t.file ? [`File: ${t.file}`] : []),
    ...(t.source === 'supplied' ? ['Licence: not checked by the studio; the person who supplied it confirms the right to use it.'] : []),
    ...(t.licence ? [`Licence: ${t.licence}`] : []),
    ...(t.source === 'codex' ? [`Made on ${t.made.split('-').reverse().join('-')} with OpenAI Sound through Codex. It carries an inaudible SynthID watermark.`, '', 'The request:', t.request] : []),
    ...(t.source === 'local' ? [`Mood asked for: ${t.mood}`, 'Made in code from sampled or synthesised instruments; no recording of anyone else\'s music.'] : []),
    '', `Another track: node tools/avatar-reel.mjs music ${rel(vd)} <file>|new|none, then cut again. The presenter is not rendered again.`, ''].join('\n'));
}
