#!/usr/bin/env node
// An avatar-led reel from a B1 Pages brief (`b1-avatar-brief v1`): a HeyGen presenter speaks, the followed account's own
// post is the B-roll, credited. Skill: skills/avatar-reel. Run from the studio workspace.
//
//   node tools/avatar-reel.mjs brief <brief.txt>                       what the brief says, and what must be settled
//   node tools/avatar-reel.mjs find <page-handle>                      which client folder holds this page
//   node tools/avatar-reel.mjs settings <client> [key=value ...]       the page's HeyGen avatar and voice (clients/<client>/avatar.json)
//   node tools/avatar-reel.mjs new <client> <slug> <brief.txt> [--file <source.mp4>]
//                                                                      the video folder; B1's copy of the source, measured
//   node tools/avatar-reel.mjs clip <video> <beat> ok|<in>-<out>[,<in>-<out>...]|none [--crop top|middle|bottom|0..1]
//                                                                      the checked clip range(s) of one beat (ok: B1's own, after looking; none: presenter only)
//   node tools/avatar-reel.mjs words <video> <words.json>              [{"beat":1,"says":"...","captions":["...","..."]}]: the spoken lines and captions
//   node tools/avatar-reel.mjs check <video>                           the script against the page's guide and the news-reporter rules, each problem with a fix
//   node tools/avatar-reel.mjs seen <video> [<n> yes --still <k> --note ".." | <n> no --note ".." | <n> out | <n> --at 20.9-22.3]
//                                                                      facts B1 saw only in the picture, each on full-size stills; one that is not there stops the voice
//   node tools/avatar-reel.mjs voice <video> [<finished.mp3>] [--words <words.json>]
//                                                                      no file: the text to voice; a file: the finished voice the person picked,
//                                                                      with ElevenLabs' own word times when they are at hand (then no Whisper)
//   node tools/avatar-reel.mjs motion <video> <prompt.md> [--photo <img>] the look's HeyGen motion prompt (skills/heygen-motion), checked
//   node tools/avatar-reel.mjs storyboard <video> [--layout full|split] [--no-open]
//                                                                      the one storyboard page (the stop before any paid render)
//   node tools/avatar-reel.mjs approve <video> --price "<HeyGen price>" only after a person said yes to script, voice, photo, storyboard and price
//   node tools/avatar-reel.mjs approve <video> --plan                  one session, two stops: a person said yes to script and storyboard, before the
//                                                                      voice exists; approve --price then covers one voice and one render
//   node tools/avatar-reel.mjs script <video>                          the HeyGen inputs, refused until the storyboard is approved
//   node tools/avatar-reel.mjs raw <video>                             a frame sheet of heygen/presenter.mp4, to check before editing
//   node tools/avatar-reel.mjs music <video> [<file>|new|auto|none] [--mood ".."] [--tempo 100] [--instruments "a, b"]
//                                                                      optional: cut picks the music by itself (tools/avatar-music.mjs)
//   node tools/avatar-reel.mjs cut <video> [--draft] [--music <file>]  heygen/presenter.mp4 + the clips -> captioned 9:16 MP4 + caption + music
//
// <video> is clients/<client>/videos/<slug>. Brand settings live in the workspace (clients/<client>/), never in the plugin.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync, renameSync, statSync } from 'node:fs';
import { join, resolve, relative, extname } from 'node:path';
import { STUDIO, PY, CLOUD, openFile } from './paths.mjs';
import { downloadCopy } from './b1-brief.mjs';
import { parseAvatarBrief, parseRanges, fitRange, script, captionWithCredit, withAiLabel, aiTextOf, stripTags, isLatin, captionChunks, wordTimes } from './avatar-brief.mjs';
import { checkScript, problemLine, readable, flat, where } from './script-check.mjs';
import { startSeen, loadSeen, seenOpen, seenLines, seenForPage, mustBeSeen, markSeen } from './avatar-seen.mjs';
import { avatarStoryboardHtml } from './avatar-storyboard-page.mjs';
import { pickMusic, supplyMusic, setMode, setBrief, safeWords, musicState, musicLine } from './avatar-music.mjs';
import { parseMotion, motionCheck, withAvoid } from './heygen-motion.mjs';

const MEDIA = join(STUDIO, 'tools', 'avatar-media.py');
const LAYOUTS = ['full', 'split'], STYLES = ['news', 'plain'], ROUTES = ['mp3', 'heygen-file', 'heygen'];
const ENGINES = ['heygen-avatar-6', 'heygen-avatar-6-turbo', 'avatar-iv', 'avatar_iii'];
const run = (bin, args, { quiet, ok } = {}) => {
  const r = spawnSync(bin, args, { encoding: 'utf8', stdio: quiet ? 'pipe' : 'inherit', cwd: STUDIO, maxBuffer: 1 << 26 });
  if (r.status !== 0 && !ok) throw new Error(`${bin} ${args.slice(0, 2).join(' ')} failed${r.stderr ? `: ${r.stderr.slice(-600)}` : ''}`);
  return r;
};
const readJson = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d);
const writeJson = (p, o) => writeFileSync(p, JSON.stringify(o, null, 1));
const rel = (p) => relative(STUDIO, p).split('\\').join('/');
const vdOf = (arg) => { const v = resolve(STUDIO, arg ?? ''); if (!existsSync(join(v, 'docs', 'avatar-brief.json'))) throw new Error(`no avatar reel at ${arg}`); return v; };
const settingsPath = (client) => join(STUDIO, 'clients', client, 'avatar.json');
const lookOf = (ab, s) => (ab.presenter ? ab.presenter.heygen_look_id : s.heygen?.avatar_id) || 'default';
const motionPath = (client, look) => join(STUDIO, 'clients', client, 'avatar', 'motion', `${slugOf(look) || 'default'}.md`);
const photoOf = (client, look) => { const d = join(STUDIO, 'clients', client, 'avatar', 'looks'), k = slugOf(look) || 'default';
  return ['jpg', 'jpeg', 'png', 'webp'].map((e) => join(d, `${k}.${e}`)).find((f) => existsSync(f)) ?? null; };
// A photo avatar (Avatar IV, a look in an avatar group) moves as its motion prompt says; a trained studio avatar has its own motion.
const needsMotion = (s) => (s.heygen?.avatar_type ?? 'photo') !== 'studio';
const slugOf = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function brief(file) {
  const b = parseAvatarBrief(readFileSync(resolve(STUDIO, file), 'utf8'));
  if (!b) throw new Error('no b1-avatar-brief v1 block with beats in that message (a b1-storyboard v1 block is the reel skill)');
  return b;
}

// In a cloud session nobody has set up client folders: the page's own folder is made on the spot, the brief holds its settings.
function needClient(client) {
  const d = join(STUDIO, 'clients', client);
  if (CLOUD && client && client === slugOf(client)) mkdirSync(d, { recursive: true });
  if (!existsSync(d)) throw new Error(`no client folder clients/${client} (run the client skill first)`);
}

function find(page) {
  const h = String(page).replace(/^@/, '').toLowerCase(), dir = join(STUDIO, 'clients'), hits = [];
  for (const c of existsSync(dir) ? readdirSync(dir) : []) {
    const s = readJson(settingsPath(c), null);
    if ((s?.instagram ?? '').replace(/^@/, '').toLowerCase() === h) hits.push({ client: c, by: 'avatar.json instagram' });
    else if (c === slugOf(h)) hits.push({ client: c, by: 'folder name' });
  }
  return hits;
}

// How the presenter gets a voice. mp3 (default): a finished ElevenLabs file goes to HeyGen. heygen-file: the same, but the file is made with a
// HeyGen voice (its create_speech tool), for a session without ElevenLabs, once a person chose that voice. heygen: the render speaks the
// script itself, only when the page asks for it (settings <client> voice_route=heygen).
const routeOf = (ab, s) => (s.heygen?.voice_route === 'heygen-file' ? 'heygen-file' : ab?.presenter ? 'mp3' : s.heygen?.voice_route || 'mp3');
const PROVIDER = { mp3: 'elevenlabs', 'heygen-file': 'heygen-file', heygen: 'heygen' };
const wantsFile = (sb) => ['elevenlabs', 'heygen-file'].includes(sb.voice?.provider);

// Missing fields of the page's settings ([] when complete). A finished voice file needs no voice ID.
function missing(client, presenter, haveVoice = false) {
  const h = readJson(settingsPath(client), {}).heygen ?? {}, set = (k) => String(h[k] ?? '').trim(), byFile = h.voice_route === 'heygen-file';
  if (presenter) {
    return [
      ...(!presenter.heygen_look_id ? ['HeyGen avatar look ID'] : []),
      ...(haveVoice || (byFile ? set('voice_id') : presenter.elevenlabs_voice_id) ? [] : [byFile ? 'HeyGen voice_id' : 'ElevenLabs voice ID']),
    ];
  }
  const route = h.voice_route || 'mp3', voice = route === 'mp3' ? 'elevenlabs_voice_id' : 'voice_id';
  return [...(set('avatar_id') ? [] : ['avatar_id']), ...(set(voice) || (haveVoice && route !== 'heygen') ? [] : [voice])];
}

function settings(client, pairs) {
  needClient(client);
  const p = settingsPath(client), s = readJson(p, { instagram: '', heygen: {} });
  s.heygen ??= {};
  for (const kv of pairs) {
    const i = kv.indexOf('='); if (i < 1) throw new Error(`not key=value: ${kv}`);
    const k = kv.slice(0, i), v = kv.slice(i + 1);
    if (k === 'instagram') s.instagram = v.replace(/^@/, '');
    else if (k === 'voice_route' && !ROUTES.includes(v)) throw new Error(`voice_route is ${ROUTES.join(' or ')}`);
    else if (k === 'engine' && !ENGINES.includes(v)) throw new Error(`engine is one of ${ENGINES.join(', ')}`);
    else if (k === 'layout' && !LAYOUTS.includes(v)) throw new Error(`layout is ${LAYOUTS.join(' or ')}`);
    else if (k === 'style' && !STYLES.includes(v)) throw new Error(`style is ${STYLES.join(' or ')}`);
    else if (k === 'ai_text' && !['caption', 'off'].includes(v)) throw new Error('ai_text is caption (the caption says the presenter is AI-generated) or off (no AI text; the person posting switches on the platform\'s AI label)');
    else if (k === 'music_under' && !(+v >= 9 && +v <= 24)) throw new Error('music_under is how many dB the music sits under the voice, 9 (clearly heard) to 24 (barely there); 20 when not set');
    else if (k === 'show') { if (v !== 'reset') throw new Error('show=reset forgets the page\'s show format; the next approved reel sets it again'); delete s.show; }
    else if (['split_shift', 'caption_y'].includes(k) && !(+v >= 0 && +v <= 1920)) throw new Error(`${k} is a number of pixels on the 1080x1920 frame`);
    else if (['avatar_id', 'avatar_name', 'voice_id', 'voice_name', 'elevenlabs_voice_id', 'elevenlabs_voice_name', 'voice_route', 'engine',
      'expressiveness', 'background', 'avatar_style', 'avatar_type'].includes(k)) s.heygen[k] = v;
    else if (['layout', 'captions_language', 'logo', 'style', 'ai_text'].includes(k)) s[k] = v;
    else if (['split_shift', 'caption_y', 'music_under'].includes(k)) (s.look ??= {})[k] = +v;
    else if (['accent', 'card_bg', 'card_fg'].includes(k)) (s.look ??= {})[k] = v;
    else throw new Error(`unknown setting ${k}`);
  }
  if (pairs.length) writeJson(p, s);
  return s;
}

// The file itself says what it is, whatever the brief says: JPEG, PNG, WebP, AVIF or HEIC.
function isPhoto(f) {
  const h = readFileSync(f).subarray(0, 16), s = h.toString('latin1');
  return (h[0] === 0xff && h[1] === 0xd8) || s.startsWith('\x89PNG') || (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') || /^ftyp(avif|avis|heic|heix|mif1)/.test(s.slice(4));
}

// A news page reports (settings <client> style=news, or the page has a guide in B1); style=plain turns the general news rules off.
const isNews = (ab, s) => (s.style ? s.style === 'news' : Boolean(ab.guide));

// The script against the page's guide and the news rules. Lines already changed keep what they were and why, for the storyboard.
function scriptCheck(ab, s) {
  const news = isNews(ab, s), now = checkScript(ab, { news });
  const old = ab.beats.some((b) => b.was) ? checkScript({ ...ab, beats: ab.beats.map((b) => (b.was ? { ...b, avatar_says: b.was, script: undefined, captions: undefined } : b)) }, { news }) : [];
  const fixed = ab.beats.flatMap((b, i) => {
    if (!b.was || flat(b.was) === flat(readable(b))) return [];
    const why = b.why || old.filter((p) => p.beat === i + 1 && !now.some((q) => q.beat === p.beat && q.type === p.type)).map((p) => p.why).join('; ');
    return [{ beat: i + 1, before: b.was, after: readable(b), why }];
  });
  return { news, problems: now, fixed };
}

function check(vd) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json')), s = readJson(settingsPath(ab.client), {}), r = scriptCheck(ab, s);
  if (!ab.guide && !r.news) { console.log('No page guide in this brief and the page is not set to style=news: nothing to check.'); return; }
  if (ab.script_check) console.log(`B1's own check: ${ab.script_check}`);
  for (const f of r.fixed) console.log(`changed  beat ${f.beat}: "${f.before}" -> "${f.after}"${f.why ? `  (${f.why})` : ''}`);
  console.log(r.problems.length ? `${r.problems.length} line(s) to fix before the storyboard:\n` + r.problems.map((p) => '  ' + problemLine(p)).join('\n') : 'Wording: nothing breaks the page\'s rules.');
  const seen = seenLines(vd, ab);
  if (seen.length) console.log('Seen only in their post, not in the caption (look at the stills yourself, then: seen <video> <n> yes|no):\n' + seen.join('\n'));
  console.log('Now read each fact against the post (code cannot):');
  ab.beats.forEach((b, i) => console.log(`  beat ${i + 1}: "${readable(b)}"${b.from ? `  source: ${b.from}` : '  source: not named, find it in the caption or the frames, or take the line out'}`));
}

async function newVideo(client, slug, file, localSource) {
  const text = readFileSync(resolve(STUDIO, file), 'utf8'), b = parseAvatarBrief(text);
  if (!b) throw new Error('no b1-avatar-brief v1 block with beats in that message');
  needClient(client);
  const vd = join(STUDIO, 'clients', client, 'videos', slug);
  const existingBrief = join(vd, 'docs', 'brief.txt');
  if (existsSync(existingBrief) && readFileSync(existingBrief, 'utf8') !== text) {
    throw new Error('this video folder already has a different brief; use a new slug for a fresh storyboard and approval');
  }
  if (existsSync(join(vd, 'docs', 'approved.json'))) {
    throw new Error('this storyboard is already approved; resume the existing reel instead of starting it again');
  }
  for (const d of ['docs', 'source', 'heygen', 'out']) mkdirSync(join(vd, d), { recursive: true });
  writeFileSync(join(vd, 'docs', 'brief.txt'), text);
  const src = join(vd, 'source', 'source.mp4'), photo = join(vd, 'source', 'photo.img');
  if (localSource) copyFileSync(resolve(STUDIO, localSource), src);
  else if (!existsSync(src)) {
    if (!b.file_url) throw new Error("the brief has no B1's copy link: ask for a fresh Copy brief from B1, or the source file (--file)");
    try { await downloadCopy(b.file_url, text, src); }
    catch (e) { throw new Error(`${e.message}. Ask for a fresh Copy brief from B1 (the link works for 7 days), or the source file (--file)`); }
  }
  if (!existsSync(photo) && isPhoto(src)) renameSync(src, photo);
  if (existsSync(photo)) {                                       // a photo post: moving shots of it, then everything works as for a video
    b.source.kind = 'image';
    writeJson(join(vd, 'docs', 'avatar-brief.json'), { client, slug, ...b });
    run(PY, [MEDIA, 'photo', vd]);
    const shots = readJson(join(vd, 'docs', 'photo.json')); let k = 0;
    for (const x of b.beats) if (x.use === 'source-clip') { x.range = shots[k++]; x.at = `${x.range[0]}-${x.range[1]}s`; delete x.ranges; }
  }
  writeJson(join(vd, 'docs', 'avatar-brief.json'), { client, slug, ...b });
  run(PY, [MEDIA, 'sheet', vd]);   // measures the file, a timed contact sheet, a strip per claimed clip
  const dur = readJson(join(vd, 'docs', 'source.json')).duration;
  const clips = b.beats.map((x, i) => {
    if (x.use !== 'source-clip') return { beat: i + 1, use: x.use, status: 'no clip' };
    const f = fitRange(x.range, dur);
    return { beat: i + 1, use: x.use, claimed: x.at, status: 'unchecked', inside: f.ok ? f.range : null, ...(x.ranges ? { claimed_ranges: x.ranges } : {}), why: f.ok ? (f.trimmed ? 'trimmed to the end of the source' : '') : f.why, note: x.note };
  });
  writeJson(join(vd, 'docs', 'clips.json'), clips);
  console.log(`Video folder: ${rel(vd)}\nSource: ${dur.toFixed(1)} s, sheet at ${rel(join(vd, 'source', 'sheet.jpg'))}`);
  console.log(existsSync(photo) ? 'Their post is a photo: each beat that shows it gets its own slow moving shot. Look at each strip, set the crop so no face is cut (clip <video> <beat> ok --crop top|middle|bottom), and say on the storyboard that it is a photo.' : b.caption_only ? 'B1 wrote this brief from the caption: every clip time is a guess until you look at the frames.' : 'Clip times are B1\'s: confirm each one against the frames.');
  for (const c of clips.filter((c) => c.use === 'source-clip'))
    console.log(`  beat ${c.beat}: ${existsSync(photo) ? 'moving shot of the photo' : 'B1 says'} ${c.claimed ?? '(none)'} (${c.note || 'no note'}); ${c.inside ? `in the file: ${c.inside.join('-')} s` : `not usable: ${c.why}`}${c.claimed_ranges ? ` and ${c.claimed_ranges.length - 1} more moment(s), one row each in the strip` : ''}${c.why && c.inside ? `, ${c.why}` : ''}; strip source/beat-${String(c.beat).padStart(2, '0')}.jpg`);
  if (startSeen(vd, b.reporting?.seen, dur).length) console.log(`Seen only in their post, B1 can be wrong: look at each still in ${rel(join(vd, 'source', 'seen'))}, then: seen ${rel(vd)} <n> yes|no\n${seenLines(vd, b).join('\n')}`);
  if (b.problems.length) console.log('To settle:\n' + b.problems.map((p) => '  - ' + p).join('\n'));
  if (b.ask.length) console.log(`Not in the brief, ask the person: ${b.ask.join('; ')}`);
  if (b.guide) console.log(`The page has its own guide: check ${rel(vd)} compares the script with it before the storyboard.`);
  const miss = missing(client, b.presenter);
  console.log(miss.length ? `Page settings missing: ${miss.join(', ')}` : 'Page settings: complete');
}

function seen(vd, n, verdict, o) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json'));
  if (n) markSeen(vd, ab, n, verdict, o, readJson(join(vd, 'docs', 'source.json')).duration);
  console.log(seenLines(vd, ab).join('\n') || 'No facts that rest on the picture alone in this brief.');
  if (seenOpen(vd, ab).length) process.exitCode = 2;
}

function clip(vd, n, spec, note, crop) {
  const clips = readJson(join(vd, 'docs', 'clips.json')), c = clips[+n - 1];
  if (!c) throw new Error(`no beat ${n}`);
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json'));
  if (spec === 'none') { Object.assign(c, { use: 'avatar-only', status: 'checked', inside: null, why: note || 'no matching moment in the source' }); ab.beats[n - 1].use = 'avatar-only'; }
  else {
    if (spec === 'ok' && !(c.claimed_ranges ?? c.inside)) throw new Error(`beat ${n}: B1 gave no usable clip time; read one from the sheet`);
    const ranges = spec === 'ok' ? c.claimed_ranges ?? [c.inside] : /^[\d.,\s-]+$/.test(String(spec)) ? parseRanges(spec) : null;
    if (!ranges) throw new Error('give the range as <in>-<out> in seconds, e.g. 3.2-7.5 (several: 3-5,8-10), ok for B1\'s own, or none');
    const dur = readJson(join(vd, 'docs', 'source.json')).duration;
    for (const r of ranges) { const f = fitRange(r, dur); if (!f.ok || f.trimmed) throw new Error(`the range ${r.join('-')} does not fit the source: ${f.why || 'it runs past the end'}`); }
    const y = { top: 0, middle: 0.5, bottom: 1 }[crop] ?? (crop === undefined ? c.crop_y ?? 0.5 : +crop);
    if (!(y >= 0 && y <= 1)) throw new Error('--crop is top, middle, bottom or a number from 0 to 1');
    Object.assign(c, { use: 'source-clip', status: 'checked', inside: ranges[0], ranges, crop_y: y, why: '', note: note || c.note || '' });
    ab.beats[n - 1].use = 'source-clip';
  }
  writeJson(join(vd, 'docs', 'clips.json'), clips); writeJson(join(vd, 'docs', 'avatar-brief.json'), ab);
  console.log(`beat ${n}: ${c.use === 'source-clip' ? `clip ${c.ranges.map((r) => r.join('-')).join(', ')} s` : 'presenter only'} (checked)`);
}

// The look's motion prompt, checked against the heygen-motion lessons and kept per look, so every reel with this look reuses it.
function motion(vd, file, photo) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json')), s = readJson(settingsPath(ab.client), {}), look = lookOf(ab, s);
  const text = readFileSync(resolve(STUDIO, file), 'utf8'), m = parseMotion(text), r = motionCheck(m);
  for (const e of r.errors) console.log('ERROR  ' + e);
  for (const w of r.warnings) console.log('WARN   ' + w);
  if (!r.ok) throw new Error('the motion prompt breaks the lessons above; fix it and run motion again (nothing saved)');
  const dest = motionPath(ab.client, look); mkdirSync(join(dest, '..'), { recursive: true });
  writeFileSync(dest, text);
  if (photo) {
    const ext = (photo.match(/\.(jpe?g|png|webp)$/i) ?? [, 'jpg'])[1].toLowerCase(), d = join(STUDIO, 'clients', ab.client, 'avatar', 'looks');
    mkdirSync(d, { recursive: true }); copyFileSync(resolve(STUDIO, photo), join(d, `${slugOf(look) || 'default'}.${ext}`));
  }
  console.log(`Motion prompt for look ${look}: ${rel(dest)} (${r.words} words, ${r.warnings.length} warning(s))`);
}

// The spoken lines and captions of one or more beats. A file, so Hindi and Gujarati survive every shell.
function words(vd, file) {
  const p = join(vd, 'docs', 'avatar-brief.json'), ab = readJson(p), rows = JSON.parse(readFileSync(resolve(STUDIO, file), 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(rows)) throw new Error('words.json is a list: [{"beat": 1, "says": "...", "script": "the same line as people read it", "why": "why it changed", "captions": ["...", "..."]}]');
  for (const r of rows) {
    if (r.beat === 'caption') { if (!String(r.text ?? '').trim()) throw new Error('{"beat": "caption", "text": "the whole Instagram caption"}'); ab.caption = String(r.text).trim(); continue; }
    const b = ab.beats[r.beat - 1];
    if (!b) throw new Error(`no beat ${r.beat}`);
    if (r.says !== undefined && !stripTags(r.says)) throw new Error(`beat ${r.beat}: the spoken line is empty`);
    if (r.captions !== undefined && !(Array.isArray(r.captions) && r.captions.every((c) => typeof c === 'string' && c.trim()))) throw new Error(`beat ${r.beat}: captions is a list of short phrases`);
    if (r.script !== undefined && !stripTags(r.script)) throw new Error(`beat ${r.beat}: script is the same line as people read it`);
    if (r.says !== undefined) {
      // A page guide is checked on the readable line. Spelled for the voice in another alphabet, the readable line has to come along.
      if (ab.guide && isLatin(readable(b)) && !isLatin(stripTags(r.says)) && r.script === undefined) throw new Error(`beat ${r.beat}: says is not in Roman letters; add "script": the same words in Roman letters, so they can be checked against the page's guide`);
      b.was ??= readable(b);
      b.avatar_says = r.says.trim(); if (r.script === undefined) delete b.script;
    }
    if (r.script !== undefined) { b.was ??= readable(b); b.script = r.script.trim(); }
    if (r.why !== undefined) b.why = String(r.why).trim().slice(0, 200);
    if (r.on_screen !== undefined) b.on_screen = String(r.on_screen).trim().slice(0, 160);
    if (r.captions !== undefined) b.captions = r.captions.map((c) => c.trim());
    for (const c of r.captions ?? []) if (c.length > 28) console.log(`WARN   beat ${r.beat}: "${c}" is ${c.length} characters; 28 at most reads best`);
  }
  writeJson(p, ab);
  console.log(`${rows.length} beat(s) updated; ${script(ab.beats).words} spoken words`);
}

const scriptHash = (beats) => createHash('sha256').update(beats.map((b) => stripTags(b.avatar_says)).join('\n')).digest('hex').slice(0, 16);
const voicePath = (vd) => join(vd, 'docs', 'voice.json');

// The finished voice: made in ElevenLabs, picked by ear by a person, then uploaded to HeyGen as audio.
function voice(vd, file, wordsFile) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json')), s = readJson(settingsPath(ab.client), {}), sc = script(ab.beats);
  mustBeSeen(vd, ab, 'The voice');
  if (routeOf(ab, s) === 'heygen') throw new Error('this page uses HeyGen\'s own voice (voice_route=heygen), so there is no file to add; settings <client> voice_route=mp3 switches to a finished file');
  if (!file) {
    const own = routeOf(ab, s) === 'heygen-file';
    console.log(JSON.stringify({ ...(own ? { heygen_voice_id: s.heygen?.voice_id || null } : { elevenlabs_voice_id: (ab.presenter ? ab.presenter.elevenlabs_voice_id : s.heygen?.elevenlabs_voice_id) || null }),
      text: sc.text, words: sc.words, estimated_seconds: sc.seconds, ...(ab.direction?.delivery ? { delivery: ab.direction.delivery } : isNews(ab, s) ? { delivery: NEWS_DELIVERY } : {}),
      note: own ? 'Paid: name the HeyGen speech cost and wait for a yes, then one create_speech with this voice and withTimestamps. Use only the delivery tags that tool lists. A person listens to it. Then: voice <video> <finished.wav> --words <the answer.json>'
        : 'Paid: name the ElevenLabs price for the takes and wait for a yes. A person picks the take by ear. Then: voice <video> <finished.mp3>' }, null, 1));
    return;
  }
  const src = resolve(STUDIO, file), ext = extname(src).toLowerCase();
  if (!existsSync(src)) throw new Error(`file not found: ${file}`);
  if (!['.mp3', '.wav', '.m4a'].includes(ext)) throw new Error('the finished voice is an MP3, WAV or M4A file');
  const r = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', src], { quiet: true });
  const d = JSON.parse(r.stdout), seconds = Math.round(+(d.format?.duration ?? 0) * 100) / 100;
  if (!d.streams?.length || !(seconds > 0.5)) throw new Error('that file has no sound');
  const dest = join(vd, 'heygen', 'voice' + ext); mkdirSync(join(vd, 'heygen'), { recursive: true });
  if (src !== dest) copyFileSync(src, dest);
  let heard = null;
  if (wordsFile) {
    heard = wordTimes(JSON.parse(readFileSync(resolve(STUDIO, wordsFile), 'utf8').replace(/^\uFEFF/, '')));
    if (!heard?.length) throw new Error('no word times in that file: a list of {"text", "start", "end"} in seconds, as ElevenLabs gives them');
    if (heard.at(-1).start > seconds + 0.2) throw new Error(`the word times run to ${heard.at(-1).end} s but the voice is ${seconds} s: they belong to another take`);
  }
  writeJson(voicePath(vd), { file: rel(dest), sha: hashOf(dest), seconds, script: scriptHash(ab.beats) });
  if (heard) writeJson(join(vd, 'docs', 'voice-words.json'), { sha: hashOf(dest), words: heard });
  console.log(`Voice: ${rel(dest)} (${seconds} s, ${(sc.words / seconds).toFixed(1)} words a second${heard ? `, ${heard.length} word times` : ''}). Make the storyboard next.`);
}

// General direction for a news page whose brief gives none (references/news-style.md).
const NEWS_DELIVERY = 'One connected talk, not separate lines. Let the news set the energy: brighter for the first surprise, relaxed and chatty after it, quieter when the subject is serious; finish warmly.';

const hashOf = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);

function storyboard(vd, noOpen, layoutArg) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json')), clips = readJson(join(vd, 'docs', 'clips.json'));
  const open = clips.filter((c) => c.use === 'source-clip' && c.status !== 'checked');
  if (open.length) throw new Error(`check the clip of beat ${open.map((c) => c.beat).join(', ')} first (node tools/avatar-reel.mjs clip ...)`);
  const unseen = seenOpen(vd, ab).filter((r) => r.state === 'open');
  if (unseen.length) mustBeSeen(vd, ab, 'The storyboard');       // a fact that is not there is shown, one nobody looked at is not
  const s = readJson(settingsPath(ab.client), {}), sc = script(ab.beats), route = routeOf(ab, s);
  const audio = route !== 'heygen' ? readJson(voicePath(vd), null) : null;
  const miss = missing(ab.client, ab.presenter, Boolean(audio));
  if (miss.length) throw new Error(`the page's ${miss.join(' and ')} are not set${miss.some((m) => /elevenlabs/i.test(m)) ? '. HeyGen\'s own voice was rejected for its accent: ask for the ElevenLabs voice ID or a finished MP3 (voice <video> <file>). Without ElevenLabs, a person can choose a HeyGen voice for a finished file: settings <client> voice_route=heygen-file voice_id=<id>. To use HeyGen\'s voice anyway: settings <client> voice_route=heygen' : ''}`);
  if (audio && audio.script !== scriptHash(ab.beats)) throw new Error('the script changed after the voice was made: make the voice again, then node tools/avatar-reel.mjs voice <video> <finished.mp3>');
  if (layoutArg !== undefined && !LAYOUTS.includes(layoutArg)) throw new Error(`--layout is ${LAYOUTS.join(' or ')}`);
  const news = isNews(ab, s), layout = layoutArg ?? (news ? s.show?.layout : null) ?? ab.layout ?? s.layout ?? 'full';   // a news page keeps one format
  if (layout !== ab.layout) { ab.layout = layout; writeJson(join(vd, 'docs', 'avatar-brief.json'), ab); }
  const seconds = audio?.seconds ?? sc.seconds;
  const heygen = s.heygen ?? {};
  const avatarId = ab.presenter ? ab.presenter.heygen_look_id : heygen.avatar_id;
  const voiceId = (route === 'heygen-file' ? heygen.voice_id : ab.presenter ? ab.presenter.elevenlabs_voice_id : route === 'mp3' ? heygen.elevenlabs_voice_id : heygen.voice_id) || null;
  const voiceName = route === 'heygen-file' ? heygen.voice_name : ab.presenter ? (heygen.elevenlabs_voice_id === voiceId && heygen.elevenlabs_voice_name) || null : route === 'mp3' ? heygen.elevenlabs_voice_name : heygen.voice_name;
  const look = lookOf(ab, s), mp = motionPath(ab.client, look);
  let mo = null;
  if (needsMotion(s)) {
    if (!existsSync(mp)) throw new Error(`no motion prompt for this look yet: look at the presenter photo, write one with the heygen-motion skill, then node tools/avatar-reel.mjs motion ${rel(vd)} <prompt.md> --photo <photo>`);
    mo = parseMotion(readFileSync(mp, 'utf8'));
    const r = motionCheck(mo);
    if (!r.ok) throw new Error(`the saved motion prompt ${rel(mp)} breaks the heygen-motion lessons: ${r.errors.join('; ')}`);
    mo = { prompt: mo.prompt, negative: mo.negative, file: rel(mp), words: r.words };
  }
  const photo = photoOf(ab.client, look), logo = s.logo ? join(STUDIO, 'clients', ab.client, s.logo) : null;
  if (logo && !existsSync(logo)) throw new Error(`the page's logo file is not at ${rel(logo)}`);
  const sb = {
    page: ab.page, client: ab.client, slug: ab.slug,
    avatar: { id: avatarId, name: ((!ab.presenter || heygen.avatar_id === avatarId) && heygen.avatar_name) || (ab.presenter ? "the page's presenter" : avatarId), brief_says: ab.avatar },
    voice: { id: voiceId, name: voiceName || voiceId || 'finished voice file', provider: PROVIDER[route],
      ...(audio ? { audio: { file: audio.file, sha: audio.sha, seconds: audio.seconds } } : {}) },
    layout, photo: photo ? { file: rel(photo), sha: hashOf(photo) } : null, logo: logo ? { file: rel(logo), sha: hashOf(logo) } : null,
    ...(layout === 'split' && ((ab.blank_end && !logo) || (news && ab.beats.at(-1).use !== 'design')) ? { blank_end: true } : {}),
    ...(news ? { news: true } : {}),
    captions_language: ab.guide?.captions_language || s.captions_language || null, engine: heygen.engine || null, expressiveness: heygen.expressiveness || null,
    background: heygen.background || null, avatar_style: heygen.avatar_style || 'normal', motion: mo,
    source: ab.source, angle: ab.angle, ai_text: aiTextOf(s.ai_text, ab.guide), caption: withAiLabel(captionWithCredit(ab.caption, ab.source.owner, ab.source.kind), aiTextOf(s.ai_text, ab.guide)), collab: ab.collab,
    beats: ab.beats.map((x, i) => {
      const c = clips[i], dropped = c.claimed && c.use !== 'source-clip' ? `B1 asked for their clip ${c.claimed}: ${c.why || 'not in the source'}, so the presenter shows` : '';
      return { n: i + 1, t: x.t, layout: x.use, says: stripTags(x.avatar_says), clip: c.use === 'source-clip' ? c.inside : null,
        ...(c.use === 'source-clip' ? { clips: c.ranges ?? [c.inside], crop_y: c.crop_y ?? 0.5, ...(layout === 'split' && x.presenter_size === 'hidden' ? { wide: true } : {}) } : {}), captions: captionsFor(x, layout), ...(x.script ? { script: stripTags(x.script) } : {}), note: dropped ? '' : c.note || x.note || '', dropped, on_screen: x.on_screen };
    }),
    script: { ...sc, text: stripTags(sc.text), seconds },
  };
  const ck = scriptCheck(ab, s);
  sb.notes = [...(layout === 'split' ? splitNotes(sb) : []), ...showNotes(sb, ab, s)];
  sb.script_check = { problems: ck.problems.map((p) => ({ where: where(p), type: p.type, line: p.line, why: p.why, fix: p.fix })), fixed: ck.fixed };
  const facts = seenForPage(vd, ab); if (facts.length) sb.seen = facts;
  const mute = sb.beats.filter((b) => layout === 'split' && b.layout !== 'design' && !b.captions?.length);
  if (mute.length) throw new Error(`beat ${mute.map((b) => b.n).join(', ')}: no captions. Write them with: words <video> <words.json>`);
  writeJson(join(vd, 'docs', 'storyboard.json'), sb);
  const dir = join(vd, 'storyboard'); mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });   // the files, not the folder (Windows locks an open folder)
  run(PY, [MEDIA, 'preview', vd]);   // storyboard/clip-NN.mp4 and .jpg for every beat with a clip
  const has = (f) => existsSync(join(dir, f)), voiceFile = audio ? 'voice' + extname(audio.file) : null;
  if (audio) copyFileSync(join(STUDIO, audio.file), join(dir, voiceFile));
  if (photo) copyFileSync(photo, join(dir, 'look' + photo.slice(photo.lastIndexOf('.'))));
  const logoImg = logo ? 'logo' + extname(logo) : null;
  if (logo) copyFileSync(logo, join(dir, logoImg));
  for (const f of sb.seen ?? []) if (f.state !== 'out') for (const x of f.stills) copyFileSync(join(vd, 'source', 'seen', x.file), join(dir, 'seen-' + x.file));
  const html = avatarStoryboardHtml({ ...sb, voiceFile, logoImg, presenterImg: photo ? 'look' + photo.slice(photo.lastIndexOf('.')) : null, beats: sb.beats.map((b) => {
    const n = String(b.n).padStart(2, '0');
    return { ...b, clipVideo: has(`clip-${n}.mp4`) ? `clip-${n}.mp4` : null, clipImg: has(`clip-${n}.jpg`) ? `clip-${n}.jpg` : null };
  }) });
  writeFileSync(join(dir, 'storyboard.html'), html);
  const a = join(vd, 'docs', 'approved.json');
  if (existsSync(a) && !yesHolds(vd, readJson(a))) rmSync(a);   // a changed storyboard needs a new yes
  if (!noOpen) openFile(join(dir, 'storyboard.html'));
  console.log(`Storyboard: ${rel(join(dir, 'storyboard.html'))}  (${sb.beats.length} beats, ${audio ? '' : 'about '}${seconds} s of presenter, ${sc.words} words, ${layout === 'split' ? 'split screen' : 'full screen'})`);
  for (const n of sb.notes) console.log('  note: ' + n);
  if (sb.script_check.problems.length) console.log(`Script: ${sb.script_check.problems.length} line(s) still break the page's rules, shown on the page. Fix them first (check ${rel(vd)}), or say why one stays.`);
  const w = waiting(vd, sb); if (w.length) console.log('Before it can be approved: ' + w.join('; '));
  if (CLOUD) {                                                   // nobody can open a folder there: one file with everything in it, and a picture for the chat
    run('node', [join(STUDIO, 'tools', 'one-file.mjs'), join(dir, 'storyboard.html'), join(vd, 'out', 'storyboard.html'), join(vd, 'out', 'storyboard.jpg')]);
    console.log(`Send the person: ${rel(join(vd, 'out', 'storyboard.jpg'))} and ${rel(join(vd, 'out', 'storyboard.html'))}`);
  }
}

// One show, every reel: a news page keeps the presenter look, voice, layout, captions and end card of its first approved reel.
const showOf = (sb) => ({ look: sb.avatar?.id ?? null, voice: sb.voice?.id ?? null, layout: sb.layout, captions_language: sb.captions_language ?? null,
  end_card: sb.logo ? 'logo' : sb.blank_end ? 'empty, the editor adds the logo' : 'none' });
const SHOW = { look: 'presenter look', voice: 'voice', layout: 'layout', captions_language: 'caption language', end_card: 'end card' };
function showNotes(sb, ab, s) {
  if (!sb.news) return [];
  const now = showOf(sb), out = s.show ? Object.keys(SHOW).filter((k) => (s.show[k] ?? null) !== now[k]).map((k) => `same show: the ${SHOW[k]} is not the one of this page's earlier reels (${s.show[k] ?? 'none'} then, ${now[k] ?? 'none'} now)`) : [];
  if (ab.guide?.wear) out.push(`the page's guide asks the presenter to wear: ${ab.guide.wear}. Look at the photo: is that what it shows?`);
  return out;
}
function keepShow(sb) {
  const p = settingsPath(sb.client), s = readJson(p, { instagram: '', heygen: {} });
  if (sb.news && !s.show) { s.show = showOf(sb); mkdirSync(join(p, '..'), { recursive: true }); writeJson(p, s); console.log('This look, voice, layout and end card are now this page\'s show format; later reels are compared with it (settings <client> show=reset to change it).'); }
}

// The captions of one beat: written ones first; else the spoken line when it is in Latin letters, else the on-screen words.
function captionsFor(b, layout) {
  if (b.captions?.length) return b.captions;
  if (layout !== 'split') return null;
  return captionChunks(isLatin(readable(b)) ? readable(b) : b.on_screen);
}

// What to look at twice in a split-screen plan, before anyone approves it (skills/avatar-reel/references/split-screen.md).
function splitNotes(sb) {
  const out = [], total = sb.beats.reduce((n, b) => n + b.says.split(/\s+/).length, 0), used = [];
  if (sb.beats[0].layout !== 'avatar-only') out.push('beat 1 opens on a clip: the presenter should be full screen for the hook');
  let pieces = 0; const still = sb.source?.kind === 'image';           // a photo's moving shots: no short pieces, no repeats to look for
  for (const b of sb.beats) {
    for (const [a, z] of still ? [] : b.clips ?? []) {
      pieces++;
      if (z - a > 2.3 + 0.05) out.push(`beat ${b.n}: clip ${a}-${z} s runs ${(z - a).toFixed(1)} s; 0.8 to 2.3 s each keeps it moving`);
      else if (z - a < 0.8) out.push(`beat ${b.n}: clip ${a}-${z} s is under 0.8 s`);
      if (used.some(([c, d]) => a < d - 0.05 && z > c + 0.05)) out.push(`beat ${b.n}: clip ${a}-${z} s repeats seconds already used`);
      used.push([a, z]);
    }
    const need = (sb.script.seconds * b.says.split(/\s+/).length) / total, have = (b.clips ?? []).reduce((n, [a, z]) => n + z - a, 0);
    if (b.clips && have < need - 0.5) out.push(`beat ${b.n}: ${have.toFixed(1)} s of clips for a line of about ${need.toFixed(1)} s`);
    if (b.layout === 'design' && !sb.logo) out.push(`beat ${b.n}: no logo file set, so the card shows words (settings <client> logo=brand/assets/<file>)`);
  }
  if (pieces && pieces < 8) out.push(`${pieces} clip pieces; under 8 good moments, keep the presenter full screen longer instead of filling`);
  return out;
}

// What still has to be on the storyboard before a person can approve it.
function waiting(vd, sb) {
  const w = [];
  if (wantsFile(sb) && !sb.voice.audio) w.push('the finished voice file (voice <video> <finished.mp3>)');
  if (sb.motion && !sb.photo) w.push('the presenter photo (motion <video> <prompt.md> --photo <photo>)');
  const gone = seenOpen(vd, readJson(join(vd, 'docs', 'avatar-brief.json'), { beats: [] }));
  if (gone.length) w.push(`a fact the stills do not show (${gone.map((r) => r.fact || r.line).join('; ')})`);
  return w;
}
// The approved files themselves: a swapped voice, photo or logo needs a new yes.
const changedFiles = (sb) => [sb.voice?.audio, sb.photo, sb.logo].filter((f) => f && !(existsSync(join(STUDIO, f.file)) && hashOf(join(STUDIO, f.file)) === f.sha)).map((f) => f.file);

// Everything a person sees on the storyboard except the voice file and the lengths that follow from it.
function planHash(sb) {
  const { notes, script_check: _c, script: sc, voice: v, ...rest } = sb, { audio, ...who } = v ?? {};
  return createHash('sha256').update(JSON.stringify({ ...rest, voice: who, text: sc?.text })).digest('hex').slice(0, 16);
}
const planPath = (vd) => join(vd, 'docs', 'approved-plan.json');
const LONGER = 1.15;   // a voice up to 15% longer than the length the price was named for is still that price's yes

// Is this earlier yes still about the storyboard on disk? before_voice: the price was agreed before the voice was made.
function yesHolds(vd, a) {
  const p = join(vd, 'docs', 'storyboard.json');
  if (!a || !existsSync(p)) return false;
  if (!a.before_voice) return a.storyboard === hashOf(p);
  const sb = readJson(p);
  return a.plan === planHash(sb) && (!sb.voice?.audio || sb.voice.audio.seconds <= a.before_voice * LONGER);
}

function approvePlan(vd) {
  const p = join(vd, 'docs', 'storyboard.json');
  if (!existsSync(p)) throw new Error('make the storyboard first');
  const sb = readJson(p), w = waiting(vd, sb).filter((x) => !/voice file/.test(x)), ch = changedFiles(sb);
  if (w.length) throw new Error(`not ready to approve, still missing: ${w.join('; ')}. Then make the storyboard again`);
  if (ch.length) throw new Error(`changed since the storyboard: ${ch.join(', ')}. Make the storyboard again`);
  writeJson(planPath(vd), { plan: planHash(sb), at: new Date().toISOString() });
  console.log(`Script and storyboard approved; nothing is paid yet. Next: name the price of the voice and of a ${Math.ceil(sb.script.seconds)} s HeyGen render, wait for a yes, then approve ${rel(vd)} --price "<both prices>"`);
}

function approve(vd, price) {
  const p = join(vd, 'docs', 'storyboard.json');
  if (!existsSync(p)) throw new Error('make the storyboard first');
  const sb = readJson(p), ch = changedFiles(sb), first = readJson(planPath(vd), null)?.plan === planHash(sb) && !sb.voice?.audio;
  const w = waiting(vd, sb).filter((x) => !(first && /voice file/.test(x)));
  if (w.length) throw new Error(`not ready to approve, still missing: ${w.join('; ')}. Then make the storyboard again`);
  if (ch.length) throw new Error(`changed since the storyboard: ${ch.join(', ')}. Make the storyboard again`);
  if (!String(price ?? '').trim() || String(price).startsWith('--')) throw new Error('name the HeyGen price the person said yes to: approve <video> --price "<price>"');
  writeJson(join(vd, 'docs', 'approved.json'), { ...(first ? { plan: planHash(sb), before_voice: sb.script.seconds } : { storyboard: hashOf(p) }), price: String(price).trim(), at: new Date().toISOString() });
  keepShow(sb);
  console.log(first ? `Price approved for one voice and one render of about ${sb.script.seconds} s (${(sb.script.seconds * LONGER).toFixed(1)} s at most). Next: make the voice, then voice ${rel(vd)} <finished.mp3> --words <words.json>, storyboard, script`
    : 'Storyboard approved. Next: node tools/avatar-reel.mjs script ' + rel(vd));
}

function approved(vd) {
  const a = join(vd, 'docs', 'approved.json'), p = join(vd, 'docs', 'storyboard.json');
  return existsSync(a) && existsSync(p) && yesHolds(vd, readJson(a)) && !changedFiles(readJson(p)).length && !(loadSeen(vd).length && seenOpen(vd, readJson(join(vd, 'docs', 'avatar-brief.json'))).length);
}

function heygenInputs(vd) {
  if (!approved(vd)) { console.error('Not approved: show the storyboard (script, voice, photo), name the HeyGen price and wait for a yes, then run approve. No render before that.'); process.exit(3); }
  const sb = readJson(join(vd, 'docs', 'storyboard.json'));
  const mp3 = wantsFile(sb);
  if (mp3 && !sb.voice.audio) { console.error(`No finished voice on this storyboard: add it (voice <video> <finished.mp3>), make the storyboard again${existsSync(join(vd, 'docs', 'approved-plan.json')) ? '' : ' and get a new yes'}.`); process.exit(3); }
  const six = /^heygen-avatar-6/.test(sb.engine ?? '');
  console.log(JSON.stringify({
    avatar_id: sb.avatar.id,
    ...(mp3 ? { audio_file: sb.voice.audio.file, audio_seconds: sb.voice.audio.seconds,
      audio_note: 'upload this exact file as a HeyGen asset and render with its asset ID as the audio; send no script and no voice ID' }
      : { voice_id: sb.voice.id, script: sb.beats.map((b) => b.says).join(' '), estimated_seconds: sb.script.seconds }),
    avatar_style: sb.avatar_style || 'normal',
    background: sb.background || null, dimension: { width: 1080, height: 1920 },
    ...(sb.engine ? { engine: sb.engine } : {}),
    ...(sb.expressiveness ? { [six ? 'motion_expressiveness' : 'expressiveness']: sb.expressiveness } : {}),
    ...(sb.motion ? { motion_prompt: withAvoid(sb.motion), motion_note: 'one text box, word for word, with its Avoid line: HeyGen has no negative field' } : {}),
    approved_price: readJson(join(vd, 'docs', 'approved.json')).price ?? null,
    save_to: rel(join(vd, 'heygen', 'presenter.mp4')),
  }, null, 1));
}

function raw(vd) {
  if (!existsSync(join(vd, 'heygen', 'presenter.mp4'))) throw new Error('no heygen/presenter.mp4 yet');
  run(PY, [MEDIA, 'raw', vd]);
}

// Reel length, end of the hook and start of the end card, from the presenter's own words. The transcript is made once.
function cues(vd) {
  if (!approved(vd)) throw new Error('the storyboard is not approved');
  if (!existsSync(join(vd, 'heygen', 'presenter.mp4'))) throw new Error(`no presenter yet: save HeyGen's video to ${rel(join(vd, 'heygen', 'presenter.mp4'))}`);
  run(PY, [MEDIA, 'cues', vd]);
  return readJson(join(vd, 'docs', 'music-cues.json'));
}

// Never part of the credit approval, and never a question: cut calls pick() by itself. This is how a person changes it.
async function music(vd, what, over) {
  const b = {};
  if (over.mood) b.mood = safeWords(over.mood);
  if (over.instruments) b.instruments = safeWords(over.instruments).split(',').map((x) => x.trim()).filter(Boolean).slice(0, 5);
  if (over.tempo !== undefined) { if (!(+over.tempo >= 50 && +over.tempo <= 180)) throw new Error('--tempo is 50 to 180 beats a minute'); b.tempo = Math.round(+over.tempo); }
  if (Object.keys(b).length) setBrief(vd, b);
  if (what === 'none') { setMode(vd, 'none'); console.log('Music: off for this reel. Next: cut'); return; }
  if (what === 'auto') { setMode(vd, 'auto'); console.log('Music: picked by the studio at the next cut'); return; }
  if (what && what !== 'new') { supplyMusic(vd, what); console.log(`Music: ${musicLine(musicState(vd).track)}. Next: cut (no new HeyGen render)`); return; }
  if (what === 'new') { setMode(vd, 'auto'); await pick(vd, cues(vd), true); return; }
  console.log(`Music: ${Object.keys(b).length ? 'mood saved; ' : ''}${musicState(vd).track ? musicLine(musicState(vd).track) : 'the studio picks it at the cut'}`);
}

async function pick(vd, c, fresh = false) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json'));
  const t = await pickMusic(vd, readJson(join(vd, 'docs', 'storyboard.json')), c, { off: Boolean(ab.no_music), hint: ab.music_mood, fresh });
  console.log(`Music: ${musicLine(t)}`);
  return t.file ? join(STUDIO, t.file) : null;
}

async function cut(vd, draft, supplied) {
  if (!approved(vd)) throw new Error('the storyboard is not approved');
  if (!existsSync(join(vd, 'heygen', 'presenter.mp4'))) throw new Error(`no presenter yet: save HeyGen's video to ${rel(join(vd, 'heygen', 'presenter.mp4'))}`);
  if (supplied) supplyMusic(vd, supplied);
  const have = musicState(vd).track;
  let track = null;
  if (!draft) track = await pick(vd, cues(vd));
  else if (have?.file && existsSync(join(STUDIO, have.file))) track = join(STUDIO, have.file);
  else console.log('Draft: no music yet, the full cut adds it');
  run(PY, [MEDIA, 'cut', vd, ...(draft ? ['--draft'] : []), ...(track ? ['--music', track] : [])]);
  if (CLOUD && !draft) share(vd);
}

// The finished reel is handed over inside the chat there, so a light copy sits beside the full one (same size and sound).
function share(vd) {
  const sb = readJson(join(vd, 'docs', 'storyboard.json')), full = join(vd, 'out', `${sb.client}-${sb.slug}-9x16.mp4`), light = full.replace(/\.mp4$/, '-light.mp4');
  run('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', full, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', light]);
  const mb = (f) => (statSync(f).size / 1048576).toFixed(1);
  console.log(`Send the person: ${rel(full)} (${mb(full)} MB, for the editor) and ${rel(light)} (${mb(light)} MB, to watch and forward)`);
}

const [cmd, ...args] = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--file', '--note', '--photo', '--crop', '--layout', '--price', '--music', '--mood', '--tempo', '--instruments', '--words', '--still', '--at'].includes(args[i - 1])));
const flag = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
try {
  if (cmd === 'brief') console.log(JSON.stringify(brief(pos[0]), null, 1));
  else if (cmd === 'find') { const h = find(pos[0]); console.log(h.length ? h.map((x) => `${x.client}  (${x.by})`).join('\n') : 'no client folder for this page yet'); }
  else if (cmd === 'settings') { const s = settings(pos[0], pos.slice(1)); console.log(JSON.stringify(s, null, 1)); const m = missing(pos[0]); if (m.length) { console.log(`missing: ${m.join(', ')}`); process.exit(2); } }
  else if (cmd === 'new') await newVideo(pos[0], pos[1], pos[2], flag('file'));
  else if (cmd === 'clip') clip(vdOf(pos[0]), pos[1], pos.slice(2).join(','), flag('note'), flag('crop'));   // PowerShell turns a,b into two arguments
  else if (cmd === 'words') words(vdOf(pos[0]), pos[1]);
  else if (cmd === 'check') check(vdOf(pos[0]));
  else if (cmd === 'seen') seen(vdOf(pos[0]), pos[1], pos[2], { still: flag('still'), note: flag('note'), at: flag('at') });
  else if (cmd === 'voice') voice(vdOf(pos[0]), pos[1], flag('words'));
  else if (cmd === 'motion') motion(vdOf(pos[0]), pos[1], flag('photo'));
  else if (cmd === 'storyboard') storyboard(vdOf(pos[0]), args.includes('--no-open'), flag('layout'));
  else if (cmd === 'approve' && args.includes('--plan')) approvePlan(vdOf(pos[0]));
  else if (cmd === 'approve') approve(vdOf(pos[0]), flag('price'));
  else if (cmd === 'script') heygenInputs(vdOf(pos[0]));
  else if (cmd === 'raw') raw(vdOf(pos[0]));
  else if (cmd === 'music') await music(vdOf(pos[0]), pos[1], { mood: flag('mood'), tempo: flag('tempo'), instruments: flag('instruments') });
  else if (cmd === 'cut') await cut(vdOf(pos[0]), args.includes('--draft'), flag('music'));
  else { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 31).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(cmd ? 1 : 0); }
} catch (e) { console.error(`avatar-reel: ${e.message}`); process.exit(1); }
