// Facts B1 read off the picture alone (`reporting.seen` in the brief: the caption does not say them). B1 can misread a moving
// picture, so each one is looked at again on full-size stills: at the moment B1 names, just before it and just after it.
// Nothing is voiced or approved while such a fact is unchecked or not really there. Used by tools/avatar-reel.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripTags } from './avatar-brief.mjs';
import { readable, flat } from './script-check.mjs';

const EDGE = 0.6;                                              // how far "just before" and "just after" are, in seconds
const r2 = (x) => Math.round(x * 100) / 100;
const file = (vd) => join(vd, 'docs', 'seen.json');
export const loadSeen = (vd) => (existsSync(file(vd)) ? JSON.parse(readFileSync(file(vd), 'utf8')) : []);
const save = (vd, rows) => writeFileSync(file(vd), JSON.stringify(rows, null, 1));

// "62-65", "62", "1:06" (B1 writes whole seconds) -> the moments to look at; [] when there is no time in it.
export function stillTimes(at, dur) {
  const t = (String(at ?? '').match(/\d+(?::\d+)?(?:\.\d+)?/g) ?? []).slice(0, 2).map((x) => x.split(':').reduce((n, p) => n * 60 + +p, 0));
  if (!t.length || Math.min(...t) > dur) return [];
  const a = Math.min(...t), z = Math.max(...t), end = Math.max(dur - 0.1, 0);
  const all = [a - EDGE, a, ...(z - a > 1 ? [(a + z) / 2] : []), z, z + EDGE].map((x) => r2(Math.min(Math.max(x, 0), end)));
  return [...new Set(all)].sort((x, y) => x - y);
}

// Full-size stills of one fact: source/seen/NN-k.jpg. A photo post has one picture, the photo itself.
function takeStills(vd, i, at, dur) {
  const dir = join(vd, 'source', 'seen'), photo = join(vd, 'source', 'photo.img'), nn = String(i + 1).padStart(2, '0');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.startsWith(nn + '-')) rmSync(join(dir, f));
  const grab = (args, name) => {
    const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args, '-frames:v', '1', '-update', '1', '-pix_fmt', 'yuvj420p', '-q:v', '2', join(dir, name)], { encoding: 'utf8' });
    return r.status === 0 && existsSync(join(dir, name));
  };
  if (existsSync(photo)) return grab(['-i', photo], `${nn}-1.jpg`) ? [{ t: null, file: `${nn}-1.jpg` }] : [];
  return stillTimes(at, dur).map((t, k) => ({ t, file: `${nn}-${k + 1}.jpg` })).filter((s) => grab(['-ss', String(s.t), '-i', join(vd, 'source', 'source.mp4')], s.file));
}

export function startSeen(vd, facts, dur) {
  rmSync(join(vd, 'source', 'seen'), { recursive: true, force: true });
  if (!facts?.length) { rmSync(file(vd), { force: true }); return []; }
  const rows = facts.map((f, i) => ({ ...f, stills: takeStills(vd, i, f.at, dur), verdict: null }));
  save(vd, rows);
  return rows;
}

// Is B1's line still anywhere in the words of this reel: spoken, on screen, captions or the Instagram caption?
const inScript = (ab, line) => Boolean(flat(line).trim()) && [
  ...ab.beats.flatMap((b) => [readable(b), stripTags(b.avatar_says), b.on_screen, (b.captions ?? []).join(' ')]),
  ab.beats.map(readable).join(' '), ab.caption].some((x) => flat(x).includes(flat(line)));

// yes: a person or Claude saw it on a still. out: taken out of the script, and the line is really gone. no / open: stops the reel.
export const seenState = (r, ab) => (r.verdict === 'yes' && r.stills.some((s) => s.file === r.still) ? 'yes' : r.verdict === 'out' && !inScript(ab, r.line) ? 'out' : r.verdict === 'no' ? 'no' : 'open');
export const seenOpen = (vd, ab) => loadSeen(vd).map((r, i) => ({ ...r, n: i + 1, state: seenState(r, ab) })).filter((r) => r.state === 'no' || r.state === 'open');

const TELL = {
  yes: (r) => `seen${r.note ? `: ${r.note}` : ''}`,
  no: (r) => `NOT THERE${r.note ? `: ${r.note}` : ''}. Take it out of the script (words <video> <words.json>), then: seen <video> ${r.n} out`,
  out: () => 'taken out of the script',
  open: (r) => (r.stills.length ? `not looked at yet: open ${r.stills.map((s) => `source/seen/${s.file}${s.t === null ? '' : ` (${s.t} s)`}`).join(', ')}` : `no still: B1's time "${r.at}" is not in the video. Find it on source/sheet.jpg, then: seen <video> ${r.n} --at <seconds>`),
};
export const seenLines = (vd, ab) => loadSeen(vd).map((r, i) => { const x = { ...r, n: i + 1 }; return `  ${x.n}. "${r.fact || r.line}" at ${r.at || '?'} s, B1 says: ${r.shows || '(nothing)'}\n     ${TELL[seenState(r, ab)](x)}`; });

// The stop itself: said before any voice, and again before any yes.
export function mustBeSeen(vd, ab, what) {
  const open = seenOpen(vd, ab);
  if (open.length) throw new Error(`${what} waits: ${open.length} fact(s) B1 saw only in their post are not confirmed on a still.\n${open.map((r) => `  ${r.n}. "${r.fact || r.line}": ${TELL[r.state](r)}`).join('\n')}`);
}

// seen <video> [<n> yes --still <k> --note ".." | <n> no --note ".." | <n> out | <n> --at 20.9-22.3]
export function markSeen(vd, ab, n, verdict, { still, note, at }, dur) {
  const rows = loadSeen(vd), r = rows[+n - 1];
  if (!r) throw new Error(rows.length ? `no fact ${n}; there are ${rows.length}` : 'this brief has no facts seen only in the picture');
  if (at !== undefined) {                                      // B1's time was off: look at another moment
    if (verdict) throw new Error('--at takes new stills; look at them first, then give yes or no');
    if (!stillTimes(at, dur).length) throw new Error(`"${at}" is not a moment of this ${dur.toFixed(1)} s video`);
    Object.assign(r, { at: String(at), at_b1: r.at_b1 ?? r.at, stills: takeStills(vd, +n - 1, at, dur), verdict: null }); delete r.still; delete r.note;
  } else if (verdict === 'out') {
    if (inScript(ab, r.line)) throw new Error(`"${r.line}" is still in the script, the captions or the Instagram caption`);
    r.verdict = 'out';
  } else if (verdict === 'yes' || verdict === 'no') {
    if (!r.stills.length) throw new Error(`fact ${n} has no still yet: seen <video> ${n} --at <seconds>`);
    if (!String(note ?? '').trim()) throw new Error('--note says what the still literally shows: the object, who holds it, what they do');
    const s = r.stills[still === undefined && r.stills.length === 1 ? 0 : +still - 1];
    if (verdict === 'yes' && !s) throw new Error(`--still says which picture shows it, 1 to ${r.stills.length}`);
    Object.assign(r, { verdict, note: String(note).trim().slice(0, 240) });
    if (s) r.still = s.file; else delete r.still;
  } else throw new Error('seen <video> <n> yes --still <k> --note "..", no --note "..", out, or --at <seconds>');
  save(vd, rows);
}

// For the storyboard: what each still shows and what was decided.
export const seenForPage = (vd, ab) => loadSeen(vd).map((r, i) => ({ n: i + 1, fact: r.fact || r.line, line: r.line, b1: r.shows, note: r.note ?? '', state: seenState(r, ab), still: r.still ?? null, stills: r.stills }));
