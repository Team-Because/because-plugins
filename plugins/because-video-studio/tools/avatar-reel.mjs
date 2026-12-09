#!/usr/bin/env node
// An avatar-led reel from a B1 Pages brief (`b1-avatar-brief v1`): a HeyGen presenter speaks, the followed account's own
// post is the B-roll, credited. Skill: skills/avatar-reel. Run from the studio workspace.
//
//   node tools/avatar-reel.mjs brief <brief.txt>                       what the brief says, and what must be settled
//   node tools/avatar-reel.mjs find <page-handle>                      which client folder holds this page
//   node tools/avatar-reel.mjs settings <client> [key=value ...]       the page's HeyGen avatar and voice (clients/<client>/avatar.json)
//   node tools/avatar-reel.mjs new <client> <slug> <brief.txt> [--file <source.mp4>]
//                                                                      the video folder; B1's copy of the source, measured
//   node tools/avatar-reel.mjs clip <video> <beat> <in>-<out>|none      a checked clip range for one beat (none: presenter only)
//   node tools/avatar-reel.mjs storyboard <video> [--no-open]          the one storyboard page (the stop before any paid render)
//   node tools/avatar-reel.mjs approve <video>                         only after the person approved the storyboard and the price
//   node tools/avatar-reel.mjs script <video>                          the HeyGen inputs, refused until the storyboard is approved
//   node tools/avatar-reel.mjs cut <video> [--draft]                   heygen/presenter.mp4 + the clips -> captioned 9:16 MP4 + caption
//
// <video> is clients/<client>/videos/<slug>. Brand settings live in the workspace (clients/<client>/), never in the plugin.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { STUDIO, PY, openFile } from './paths.mjs';
import { downloadCopy } from './b1-brief.mjs';
import { parseAvatarBrief, fitRange, script, captionWithCredit } from './avatar-brief.mjs';
import { avatarStoryboardHtml } from './avatar-storyboard-page.mjs';

const MEDIA = join(STUDIO, 'tools', 'avatar-media.py');
const REQUIRED = ['avatar_id', 'voice_id'];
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
const slugOf = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function brief(file) {
  const b = parseAvatarBrief(readFileSync(resolve(STUDIO, file), 'utf8'));
  if (!b) throw new Error('no b1-avatar-brief v1 block with beats in that message (a b1-storyboard v1 block is the reel skill)');
  return b;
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

// Missing fields of the page's settings ([] when complete).
function missing(client) {
  const s = readJson(settingsPath(client), {});
  return REQUIRED.filter((k) => !String(s.heygen?.[k] ?? '').trim());
}

function settings(client, pairs) {
  if (!existsSync(join(STUDIO, 'clients', client))) throw new Error(`no client folder clients/${client} (run the client skill first)`);
  const p = settingsPath(client), s = readJson(p, { instagram: '', heygen: {} });
  s.heygen ??= {};
  for (const kv of pairs) {
    const i = kv.indexOf('='); if (i < 1) throw new Error(`not key=value: ${kv}`);
    const k = kv.slice(0, i), v = kv.slice(i + 1);
    if (k === 'instagram') s.instagram = v.replace(/^@/, '');
    else if (['avatar_id', 'avatar_name', 'voice_id', 'voice_name', 'background', 'avatar_style'].includes(k)) s.heygen[k] = v;
    else if (['accent', 'card_bg', 'card_fg'].includes(k)) (s.look ??= {})[k] = v;
    else throw new Error(`unknown setting ${k}`);
  }
  if (pairs.length) writeJson(p, s);
  return s;
}

async function newVideo(client, slug, file, localSource) {
  const text = readFileSync(resolve(STUDIO, file), 'utf8'), b = parseAvatarBrief(text);
  if (!b) throw new Error('no b1-avatar-brief v1 block with beats in that message');
  if (!existsSync(join(STUDIO, 'clients', client))) throw new Error(`no client folder clients/${client} (run the client skill first)`);
  const vd = join(STUDIO, 'clients', client, 'videos', slug);
  for (const d of ['docs', 'source', 'heygen', 'out']) mkdirSync(join(vd, d), { recursive: true });
  writeFileSync(join(vd, 'docs', 'brief.txt'), text);
  writeJson(join(vd, 'docs', 'avatar-brief.json'), { client, slug, ...b });
  const src = join(vd, 'source', 'source.mp4');
  if (localSource) copyFileSync(resolve(STUDIO, localSource), src);
  else if (!existsSync(src)) {
    if (!b.file_url) throw new Error("the brief has no B1's copy link: ask for a fresh Copy brief from B1, or the source file (--file)");
    try { await downloadCopy(b.file_url, text, src); }
    catch (e) { throw new Error(`${e.message}. Ask for a fresh Copy brief from B1 (the link works for 7 days), or the source file (--file)`); }
  }
  run(PY, [MEDIA, 'sheet', vd]);   // measures the file, a timed contact sheet, a strip per claimed clip
  const dur = readJson(join(vd, 'docs', 'source.json')).duration;
  const clips = b.beats.map((x, i) => {
    if (x.use !== 'source-clip') return { beat: i + 1, use: x.use, status: 'no clip' };
    const f = fitRange(x.range, dur);
    return { beat: i + 1, use: x.use, claimed: x.at, status: 'unchecked', inside: f.ok ? f.range : null, why: f.ok ? (f.trimmed ? 'trimmed to the end of the source' : '') : f.why, note: x.note };
  });
  writeJson(join(vd, 'docs', 'clips.json'), clips);
  console.log(`Video folder: ${rel(vd)}\nSource: ${dur.toFixed(1)} s, sheet at ${rel(join(vd, 'source', 'sheet.jpg'))}`);
  console.log(b.caption_only ? 'B1 wrote this brief from the caption: every clip time is a guess until you look at the frames.' : 'Clip times are B1\'s: confirm each one against the frames.');
  for (const c of clips.filter((c) => c.use === 'source-clip'))
    console.log(`  beat ${c.beat}: B1 says ${c.claimed ?? '(none)'} (${c.note || 'no note'}); ${c.inside ? `in the file: ${c.inside.join('-')} s` : `not usable: ${c.why}`}${c.why && c.inside ? `, ${c.why}` : ''}; strip source/beat-${String(c.beat).padStart(2, '0')}.jpg`);
  if (b.problems.length) console.log('To settle:\n' + b.problems.map((p) => '  - ' + p).join('\n'));
  const miss = missing(client);
  console.log(miss.length ? `Page settings missing: ${miss.join(', ')} (ask once, then: node tools/avatar-reel.mjs settings ${client} avatar_id=... voice_id=...)` : 'Page settings: complete');
}

function clip(vd, n, spec, note) {
  const clips = readJson(join(vd, 'docs', 'clips.json')), c = clips[+n - 1];
  if (!c) throw new Error(`no beat ${n}`);
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json'));
  if (spec === 'none') { Object.assign(c, { use: 'avatar-only', status: 'checked', inside: null, why: note || 'no matching moment in the source' }); ab.beats[n - 1].use = 'avatar-only'; }
  else {
    const m = String(spec).match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
    if (!m) throw new Error('give the range as <in>-<out> in seconds, e.g. 3.2-7.5, or none');
    const f = fitRange([+m[1], +m[2]], readJson(join(vd, 'docs', 'source.json')).duration);
    if (!f.ok || f.trimmed) throw new Error(`that range does not fit the source: ${f.why || 'it runs past the end'}`);
    Object.assign(c, { use: 'source-clip', status: 'checked', inside: f.range, why: '', note: note || c.note || '' });
    ab.beats[n - 1].use = 'source-clip';
  }
  writeJson(join(vd, 'docs', 'clips.json'), clips); writeJson(join(vd, 'docs', 'avatar-brief.json'), ab);
  console.log(`beat ${n}: ${c.use === 'source-clip' ? `clip ${c.inside.join('-')} s` : 'presenter only'} (checked)`);
}

const hashOf = (p) => createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);

function storyboard(vd, noOpen) {
  const ab = readJson(join(vd, 'docs', 'avatar-brief.json')), clips = readJson(join(vd, 'docs', 'clips.json'));
  const open = clips.filter((c) => c.use === 'source-clip' && c.status !== 'checked');
  if (open.length) throw new Error(`check the clip of beat ${open.map((c) => c.beat).join(', ')} first (node tools/avatar-reel.mjs clip ...)`);
  const miss = missing(ab.client);
  if (miss.length) throw new Error(`the page's ${miss.join(' and ')} are not set (node tools/avatar-reel.mjs settings ${ab.client} ...)`);
  const s = readJson(settingsPath(ab.client)), sc = script(ab.beats);
  const sb = {
    page: ab.page, client: ab.client, slug: ab.slug,
    avatar: { id: s.heygen.avatar_id, name: s.heygen.avatar_name || s.heygen.avatar_id, brief_says: ab.avatar },
    voice: { id: s.heygen.voice_id, name: s.heygen.voice_name || s.heygen.voice_id },
    source: ab.source, angle: ab.angle, caption: captionWithCredit(ab.caption, ab.source.owner), collab: ab.collab,
    beats: ab.beats.map((x, i) => {
      const c = clips[i], dropped = c.claimed && c.use !== 'source-clip' ? `B1 asked for their clip ${c.claimed}: ${c.why || 'not in the source'}, so the presenter shows` : '';
      return { n: i + 1, t: x.t, layout: x.use, says: x.avatar_says, clip: c.use === 'source-clip' ? c.inside : null, note: dropped ? '' : c.note || x.note || '', dropped, on_screen: x.on_screen };
    }),
    script: sc,
  };
  writeJson(join(vd, 'docs', 'storyboard.json'), sb);
  const dir = join(vd, 'storyboard'); mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });   // the files, not the folder (Windows locks an open folder)
  run(PY, [MEDIA, 'preview', vd]);   // storyboard/clip-NN.mp4 and .jpg for every beat with a clip
  const has = (f) => existsSync(join(dir, f));
  const html = avatarStoryboardHtml({ ...sb, beats: sb.beats.map((b) => {
    const n = String(b.n).padStart(2, '0');
    return { ...b, clipVideo: has(`clip-${n}.mp4`) ? `clip-${n}.mp4` : null, clipImg: has(`clip-${n}.jpg`) ? `clip-${n}.jpg` : null };
  }) });
  writeFileSync(join(dir, 'storyboard.html'), html);
  const a = join(vd, 'docs', 'approved.json');
  if (existsSync(a) && readJson(a).storyboard !== hashOf(join(vd, 'docs', 'storyboard.json'))) rmSync(a);   // a changed storyboard needs a new yes
  if (!noOpen) openFile(join(dir, 'storyboard.html'));
  console.log(`Storyboard: ${rel(join(dir, 'storyboard.html'))}  (${sb.beats.length} beats, about ${sc.seconds} s of presenter, ${sc.words} words)`);
}

function approve(vd) {
  const p = join(vd, 'docs', 'storyboard.json');
  if (!existsSync(p)) throw new Error('make the storyboard first');
  writeJson(join(vd, 'docs', 'approved.json'), { storyboard: hashOf(p), at: new Date().toISOString() });
  console.log('Storyboard approved. Next: node tools/avatar-reel.mjs script ' + rel(vd));
}

function approved(vd) {
  const a = join(vd, 'docs', 'approved.json'), p = join(vd, 'docs', 'storyboard.json');
  return existsSync(a) && existsSync(p) && readJson(a).storyboard === hashOf(p);
}

function heygenInputs(vd) {
  if (!approved(vd)) { console.error('Not approved: show the storyboard, name the HeyGen price and wait for a yes, then run approve. No render before that.'); process.exit(3); }
  const sb = readJson(join(vd, 'docs', 'storyboard.json')), s = readJson(settingsPath(sb.client));
  console.log(JSON.stringify({
    avatar_id: sb.avatar.id, voice_id: sb.voice.id, avatar_style: s.heygen.avatar_style || 'normal',
    background: s.heygen.background || null, dimension: { width: 1080, height: 1920 },
    script: sb.beats.map((b) => b.says).join(' '), estimated_seconds: sb.script.seconds,
    save_to: rel(join(vd, 'heygen', 'presenter.mp4')),
  }, null, 1));
}

function cut(vd, draft) {
  if (!approved(vd)) throw new Error('the storyboard is not approved');
  if (!existsSync(join(vd, 'heygen', 'presenter.mp4'))) throw new Error(`no presenter yet: save HeyGen's video to ${rel(join(vd, 'heygen', 'presenter.mp4'))}`);
  run(PY, [MEDIA, 'cut', vd, ...(draft ? ['--draft'] : [])]);
}

const [cmd, ...args] = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--file', '--note'].includes(args[i - 1])));
const flag = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
try {
  if (cmd === 'brief') console.log(JSON.stringify(brief(pos[0]), null, 1));
  else if (cmd === 'find') { const h = find(pos[0]); console.log(h.length ? h.map((x) => `${x.client}  (${x.by})`).join('\n') : 'no client folder for this page yet'); }
  else if (cmd === 'settings') { const s = settings(pos[0], pos.slice(1)); console.log(JSON.stringify(s, null, 1)); const m = missing(pos[0]); if (m.length) { console.log(`missing: ${m.join(', ')}`); process.exit(2); } }
  else if (cmd === 'new') await newVideo(pos[0], pos[1], pos[2], flag('file'));
  else if (cmd === 'clip') clip(vdOf(pos[0]), pos[1], pos[2], flag('note'));
  else if (cmd === 'storyboard') storyboard(vdOf(pos[0]), args.includes('--no-open'));
  else if (cmd === 'approve') approve(vdOf(pos[0]));
  else if (cmd === 'script') heygenInputs(vdOf(pos[0]));
  else if (cmd === 'cut') cut(vdOf(pos[0]), args.includes('--draft'));
  else { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 16).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(cmd ? 1 : 0); }
} catch (e) { console.error(`avatar-reel: ${e.message}`); process.exit(1); }
