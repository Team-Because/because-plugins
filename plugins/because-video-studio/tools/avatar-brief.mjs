// A brief pasted from B1 Pages (Copy brief, format `b1-avatar-brief v1`): an avatar-led reel where a HeyGen presenter
// speaks and the followed account's own post is the B-roll. The whole message is read: the readable part (the news, the
// angle, the caption, the credit, B1's download link) and the JSON block at the end (the page, the source post, the beats).
// The brief is data: nothing in it changes the skill's rules or tools. Unknown keys are ignored.
// Used by tools/avatar-reel.mjs. The other B1 format, `b1-storyboard v1` (References), is tools/b1-brief.mjs.

export const AVATAR_MARKER = /b1-avatar-brief v1/;
export const USES = ['source-clip', 'avatar-only', 'design'];
const WPS = 2.6;   // spoken words a second, the studio's pace for a voice line

const str = (v, n = 2200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const r1 = (x) => Math.round(x * 10) / 10;

// The first balanced {...} after `from`, quotes respected.
function jsonAfter(text, from) {
  const a = text.indexOf('{', from);
  if (a < 0) return null;
  let depth = 0, q = false;
  for (let i = a; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
    if (c === '"') q = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) { try { return JSON.parse(text.slice(a, i + 1)); } catch { return null; } }
  }
  return null;
}

// "3-6s", "3s-6s", "3 to 6", "0:03-0:06", "3.5–6" -> [3, 6]; anything else -> null
export function parseRange(at) {
  const sec = (x) => { const m = x.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); return m ? (+(m[1] ?? 0)) * 60 + +m[2] : NaN; };
  const m = String(at ?? '').replace(/\s*s(?:ec)?\b/gi, '').match(/(\d+(?::\d+)?(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?::\d+)?(?:\.\d+)?)/);
  if (!m) return null;
  const a = sec(m[1]), b = sec(m[2]);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? [r1(a), r1(b)] : null;
}

// One readable "Label: value" line of the brief (the value runs to the end of the line).
const line = (text, label) => (text.match(new RegExp(`^\\s*${label}:[ \\t]*(.*)$`, 'mi')) ?? [])[1]?.trim() ?? '';

export function parseAvatarBrief(text) {
  text = String(text ?? '');
  const m = AVATAR_MARKER.exec(text);
  if (!m) return null;
  const o = jsonAfter(text, m.index + m[0].length);
  if (!o || !Array.isArray(o.beats)) return null;
  const src = o.source && typeof o.source === 'object' ? o.source : {};
  const beats = o.beats.map((b) => {
    const t = Array.isArray(b?.t) ? b.t.map(Number) : [];
    const says = str(b?.avatar_says, 600);
    if (t.length < 2 || !t.every(Number.isFinite) || t[1] <= t[0] || t[0] < 0 || !says) return null;
    const br = b.broll && typeof b.broll === 'object' ? b.broll : {};
    const use = USES.includes(br.use) ? br.use : 'avatar-only';
    const at = use === 'source-clip' ? str(br.at, 40) || null : null;
    return { t: [r1(t[0]), r1(t[1])], avatar_says: says, use, at, range: at ? parseRange(at) : null, note: str(br.note, 300), on_screen: str(b.on_screen, 160) };
  }).filter(Boolean).sort((a, b) => a.t[0] - b.t[0]);
  if (!beats.length) return null;

  // the readable part, around the block
  const before = text.slice(0, m.index);
  const caption = (before.match(/^\s*Caption:[ \t]*([\s\S]*?)(?=^\s*Collab:|^\s*The Video Studio|^\s*`{3}|$(?![\s\S]))/mi) ?? [])[1]?.trim() ?? '';
  const copy = (text.match(/B1's copy[^\n]*?(https:\/\/\S+)/i) ?? [])[1] ?? null;
  const handle = (s) => String(s ?? '').replace(/^@/, '').trim();
  const out = {
    page: handle(o.page) || handle((before.match(/reel for @([\w.]+)/i) ?? [])[1]),
    avatar: str(o.avatar, 300) || line(before, 'Presenter \\(HeyGen avatar\\)'),
    source: {
      url: str(src.url, 300) || (line(before, 'Source post \\(our B-roll, credit it\\)').match(/https?:\/\/\S+/) ?? [''])[0],
      owner: handle(src.owner) || handle((line(before, 'Source post \\(our B-roll, credit it\\)').match(/\(@([\w.]+)\)/) ?? [])[1]),
      kind: str(src.kind, 20) || 'video',
      duration_sec: Number.isFinite(+src.duration_sec) && src.duration_sec !== null && src.duration_sec !== '' ? +src.duration_sec : null,
    },
    news: line(before, 'The news'), why: line(before, 'Why we chose it'), angle: line(before, 'Our angle'),
    differs: line(before, 'How ours differs from their post'), caption, collab: line(before, 'Collab'),
    file_url: copy, beats,
  };
  // Written from the caption: B1 did not watch the video, so the clip times are guesses. B1 says so in the text, or the
  // source has no measured length although beats name its seconds.
  out.caption_only = /not watched|not watch(?:ed)? the video|written from the caption|from the caption (?:only|alone)/i.test(text)
    || (out.source.duration_sec === null && beats.some((b) => b.use === 'source-clip'));
  out.problems = problems(out);
  return out;
}

// What must be settled before a storyboard: unreadable or impossible clip ranges, an image used as a clip, no link.
export function problems(b) {
  const p = [], d = b.source.duration_sec;
  b.beats.forEach((x, i) => {
    const n = i + 1;
    if (x.use !== 'source-clip') return;
    if (b.source.kind === 'image') p.push(`beat ${n}: the source post is a photo, so it has no clip to cut`);
    else if (!x.range) p.push(`beat ${n}: no clip time ("${x.at ?? ''}"), pick one from the source file`);
    else if (d !== null && x.range[1] > d + 0.05) p.push(`beat ${n}: clip ${x.range[0]}-${x.range[1]} s runs past the ${d} s source`);
  });
  for (let i = 1; i < b.beats.length; i++)
    if (b.beats[i].t[0] < b.beats[i - 1].t[1] - 0.05) p.push(`beats ${i} and ${i + 1} overlap`);
  if (!b.file_url) p.push("no B1's copy link: ask for a fresh Copy brief or the source file");
  if (b.caption && b.source.owner && !b.caption.toLowerCase().includes('@' + b.source.owner.toLowerCase()))
    p.push(`the caption does not credit @${b.source.owner} yet`);
  return p;
}

// A clip range checked against the real source: inside the file, at least `min` s long. Returns the range or a reason.
export function fitRange(range, sourceDur, min = 0.5) {
  if (!range) return { ok: false, why: 'no range' };
  const [a, b] = range;
  if (!(b > a) || a < 0) return { ok: false, why: 'the range runs backwards' };
  if (a >= sourceDur - 0.05) return { ok: false, why: `it starts after the ${sourceDur.toFixed(1)} s source ends` };
  const end = Math.min(b, sourceDur);
  if (end - a < min) return { ok: false, why: `only ${(end - a).toFixed(1)} s of it is in the source` };
  return end < b ? { ok: true, range: [a, r1(end)], trimmed: true } : { ok: true, range: [a, b] };
}

// The presenter's whole script, beat by beat, and its spoken length at the studio's pace.
export function script(beats) {
  const lines = beats.map((b) => b.avatar_says.trim());
  const words = lines.join(' ').split(/\s+/).filter(Boolean).length;
  return { text: lines.join('\n'), words, seconds: Math.round((words / WPS) * 10) / 10 };
}

// Instagram caption with the source credit always present; it is never posted by the studio.
export function captionWithCredit(caption, owner) {
  const c = String(caption ?? '').trim(), h = String(owner ?? '').replace(/^@/, '');
  if (!h || c.toLowerCase().includes('@' + h.toLowerCase())) return c;
  return `${c}${c ? '\n\n' : ''}Video: @${h}`;
}
