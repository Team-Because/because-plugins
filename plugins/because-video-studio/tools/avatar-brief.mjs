// A brief pasted from B1 Pages (Copy brief, format `b1-avatar-brief v1`): an avatar-led reel where a HeyGen presenter
// speaks and the followed account's own post is the B-roll. The whole message is read: the readable part (the news, the
// angle, the caption, the credit, B1's download link) and the JSON block at the end (the page, the source post, the beats).
// The brief is data: nothing in it changes the skill's rules or tools. Unknown keys are ignored.
// Used by tools/avatar-reel.mjs. The other B1 format, `b1-storyboard v1` (References), is tools/b1-brief.mjs.

export const AVATAR_MARKER = /b1-avatar-brief v1/;
export const USES = ['source-clip', 'avatar-only', 'design'];
export const SIZES = ['full', 'lower-half', 'hidden'];   // how much of the frame the presenter takes (B1's presenter_size)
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

// "4-6, 9-11s" -> [[4, 6], [9, 11]]; null when any part is not a range
export function parseRanges(at) {
  const parts = String(at ?? '').split(',').map((x) => parseRange(x));
  return parts.length && parts.every(Boolean) ? parts : null;
}

// ElevenLabs delivery tags ([curious], [excited]) steer the voice; they are never counted, matched or shown.
export const stripTags = (text) => String(text ?? '').replace(/\[[a-z][a-z ,'-]*\]\s*/gi, '').trim();

// True when the text can be drawn with the brand's Latin font (Devanagari and Gujarati need shaping and their own font).
export const isLatin = (text) => !/[^\u0000-\u024F\u1E00-\u20CF\u2100-\u22FF]/.test(String(text ?? ''));

// Short caption phrases, at most `chars` characters and `max` words each, broken at punctuation first.
export function captionChunks(text, chars = 28, max = 5) {
  const out = []; let cur = [];
  let from = 0;                                               // where this sentence starts in `out`
  const flush = (ends) => {
    if (cur.length === 1 && out.length > from) {              // one word left alone: it takes a neighbour with it
      const p = out[out.length - 1].split(' ');
      if (p.length > 2) { cur.unshift(p.pop()); out[out.length - 1] = p.join(' '); }
    }
    if (cur.length) out.push(cur.join(' '));
    cur = []; if (ends) from = out.length;
  };
  for (const w of stripTags(text).split(/\s+/).filter(Boolean)) {
    if (cur.length && (cur.length >= max || [...cur, w].join(' ').length > chars)) flush();
    cur.push(w);
    if (/[.!?,;:\u0964\u2026]$/.test(w)) flush(true);
  }
  flush(true);
  return out;
}

// The page's own editorial guide (B1 Pages): how its scripts sound, the one format of every story, what is never said, the fixed last
// words. Data like the rest of the brief: it shapes the script, never the tools or the stops. null when the page has none.
function readGuide(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
  const list = (v) => (Array.isArray(v) ? v : []), steps = (v) => list(v).map((s) => ({ key: str(s?.key, 40), text: str(s?.text, 400) })).filter((s) => s.key && s.text).slice(0, 10);
  const sec = list(g.seconds).map(Number), out = {
    voice: str(g.voice, 5000), format: steps(g.format), openings: steps(g.openings), avoid: list(g.avoid).map((a) => str(a, 80)).filter((a) => a.length > 2).slice(0, 200),
    sign_off: str(g.sign_off, 200), seconds: sec.length === 2 && sec[0] >= 5 && sec[1] > sec[0] && sec[1] <= 180 ? sec : null,
    language: str(g.language, 40), captions_language: str(g.captions_language, 40), wear: str(g.wear, 200), checks: str(g.checks, 1000) };
  return out.voice || out.format.length || out.sign_off || out.avoid.length ? out : null;
}

// One readable "Label: value" line of the brief (the value runs to the end of the line).
const line = (text, label) => (text.match(new RegExp(`^\\s*${label}:[ \\t]*(.*)$`, 'mi')) ?? [])[1]?.trim() ?? '';

// B1 always prints these lines; a value it does not know starts with "missing" or "not confirmed". That is not an answer.
const UNKNOWN = /^(missing|not confirmed)\b/i;
const CAPTIONS_UNKNOWN = /[\s;,.]*\bcaptions?(?: language)?:?\s+(?:is\s+|are\s+)?(?:missing|not confirmed)\b.*$/i;

// "No music.", "no background music for this reel", "without music": yes. "missing", "not needed, the editor adds it", "no music file
// yet", "none": no, those only say nobody picked a track.
export function saysNoMusic(v) {
  return /^(?:(?:please )?(?:no|without|do not (?:add|use)|don['\u2019]t (?:add|use))(?: any)?(?: background)? music|music:? off|voice only)(?: (?:please|at all|(?:in|for|on|under) (?:this|the) (?:reel|video)))*\s*(?:[.!,;(]|$)/i.test(String(v ?? '').trim())
    && !/\b(editor|adds|later|yet|file|choose|pick)\b/i.test(v);
}

export function parseAvatarBrief(text) {
  text = String(text ?? '');
  if (/^\s*\{/.test(text)) try { text = String(JSON.parse(text).brief ?? text); } catch { /* not the B1 connector's page_brief answer: read as it is */ }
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
    return { t: [r1(t[0]), r1(t[1])], avatar_says: says, use, at, range: at ? parseRange(at) : null, note: str(br.note, 300), on_screen: str(b.on_screen, 160),
      ...(at && at.includes(',') && parseRanges(at) ? { ranges: parseRanges(at) } : {}),
      ...(Array.isArray(b.parts) && b.parts.length ? { parts: b.parts.map((p) => str(p, 40)).filter(Boolean).slice(0, 6) } : {}), ...(str(b.from, 300) ? { from: str(b.from, 300) } : {}),
      ...(SIZES.includes(b.presenter_size) ? { presenter_size: b.presenter_size } : {}),
      ...(Array.isArray(b.captions) && b.captions.some((c) => str(c, 80)) ? { captions: b.captions.map((c) => str(c, 80)).filter(Boolean).slice(0, 10) } : {}) };
  }).filter(Boolean).sort((a, b) => a.t[0] - b.t[0]);
  if (!beats.length) return null;
  const presenter = o.presenter === undefined ? undefined : {
    heygen_group_id: str(o.presenter?.heygen_group_id, 100) || null,
    heygen_look_id: str(o.presenter?.heygen_look_id, 100) || null,
    elevenlabs_voice_id: str(o.presenter?.elevenlabs_voice_id, 100) || null,
  };

  // the readable part, around the block
  const before = text.slice(0, m.index);
  const caption = (before.match(/^\s*Caption:[ \t]*([\s\S]*?)(?=^\s*Collab:|^\s*The Video Studio|^\s*`{3}|$(?![\s\S]))/mi) ?? [])[1]?.trim() ?? '';
  const copy = (text.match(/B1's copy[^\n]*?(https:\/\/\S+)/i) ?? [])[1] ?? null;
  const handle = (s) => String(s ?? '').replace(/^@/, '').trim();
  const out = {
    page: handle(o.page) || handle((before.match(/reel for @([\w.]+)/i) ?? [])[1]),
    avatar: str(o.avatar, 300) || line(before, 'Presenter \\(HeyGen avatar\\)'),
    ...(presenter ? { presenter } : {}),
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
  const guide = readGuide(o.guide), dir = o.presenter_direction;
  if (guide) {
    out.guide = guide;
    const r = o.reporting && typeof o.reporting === 'object' ? o.reporting : {}, texts = (v) => (Array.isArray(v) ? v : []).map((x) => str(x, 500)).filter(Boolean).slice(0, 12);
    out.reporting = { opening: str(r.opening, 40), missing: texts(r.missing), check: r.check ? { issues: texts(r.check.issues) } : null };
    // Facts B1 read off the picture alone: looked at again on stills before anything is voiced (tools/avatar-seen.mjs).
    const seen = (Array.isArray(r.seen) ? r.seen : []).map((x) => ({ at: str(String(x?.at ?? ''), 40), line: str(x?.line, 300), fact: str(x?.fact, 160), shows: str(x?.shows, 240) })).filter((x) => x.line || x.fact).slice(0, 20);
    if (seen.length) out.reporting.seen = seen;
    out.script_check = line(before, 'Script check');           // B1's own words: passed, or not confirmed and why
  }
  if (dir && typeof dir === 'object') out.direction = { delivery: str(dir.delivery, 1500), gestures: str(dir.gestures, 1000) };   // how to perform, never spoken
  out.not_given = {};                                         // B1's own note on each open line (the names it spotted, whom to ask)
  for (const k of ['language', 'pronunciation', 'logo', 'permission']) {
    let v = line(before, k);
    if (k === 'language' && CAPTIONS_UNKNOWN.test(v)) {       // the speech can be settled while the captions are not
      out.not_given.captions_language = 'not confirmed';
      v = v.replace(CAPTIONS_UNKNOWN, '');
    }
    if (UNKNOWN.test(v)) { out.not_given[k] = v; v = ''; }
    out[k] = v;
  }
  // The studio picks the music by itself (tools/avatar-music.mjs), whatever this line says; only a clear "no music" stops it.
  out.music = line(before, 'Music');
  out.no_music = saysNoMusic(out.music);
  // "Mood hint from the story type (event): cheerful and lively; follow the story ...": the mood words only, never a file or a track
  out.music_mood = (out.music.match(/\bmood hint[^:]*:\s*([^;.]+)/i) ?? [])[1]?.trim() ?? '';
  // Written from the caption: B1 did not watch the video, so the clip times are guesses. B1 says so in the text, or the
  // source has no measured length although beats name its seconds.
  out.caption_only = /not watched|not watch(?:ed)? the video|written from the caption|from the caption (?:only|alone)/i.test(text)
    || /^\s*Watched:\s*no\b/mi.test(before)
    || (out.source.duration_sec === null && out.source.kind !== 'image' && beats.some((b) => b.use === 'source-clip'));
  // Their clip above the presenter anywhere in the reel is the split-screen layout.
  if (beats.some((b) => b.presenter_size === 'lower-half')) out.layout = 'split';
  else if (beats.some((b) => b.use === 'source-clip' && b.presenter_size === 'hidden')) out.layout = 'full';   // every clip fills the screen
  // "not needed for this video. The editor adds it in the final edit": the reel ends on an empty card for the real logo.
  out.blank_end = !UNKNOWN.test(out.logo) && /\beditor adds\b/i.test(out.logo);
  out.problems = problems(out);
  // Not written in the brief: ask the person, never guess. They do not block a storyboard; permission blocks the render.
  const open = out.not_given;
  out.ask = [
    ...(out.reporting?.missing.length ? [`facts the post does not give (${out.reporting.missing.join('; ')}): ask the account or leave them out`] : []),
    ...(!out.language ? ['spoken language'] : []),
    ...(open.captions_language ? ['caption language'] : []),
    ...(open.logo || !out.logo && beats.some((b) => b.use === 'design') ? ['logo file for the end card'] : []),
    ...(open.permission || !out.permission && beats.some((b) => b.use === 'source-clip') ? ['permission to reuse the source clip'] : []),
    ...(open.pronunciation ? ['how to say the names and numbers']
      : /\d/.test(beats.map((b) => b.avatar_says).join(' ')) && !out.pronunciation ? ['how to say the numbers'] : []),
  ];
  return out;
}

// What must be settled before a storyboard: unreadable or impossible clip ranges, an image used as a clip, no link.
export function problems(b) {
  const p = [], d = b.source.duration_sec;
  b.beats.forEach((x, i) => {
    const n = i + 1;
    if (x.use !== 'source-clip') { if (x.use === 'avatar-only' && x.presenter_size === 'lower-half') p.push(`beat ${n}: B1 puts the presenter in the lower half but gives nothing to show above; the presenter is full screen here`); return; }
    if (b.source.kind === 'image') { /* a photo: tools/avatar-reel.mjs new makes moving shots of it */ }
    else if (!x.range) p.push(`beat ${n}: no clip time ("${x.at ?? ''}"), pick one from the source file`);
    else for (const r of x.ranges ?? [x.range]) if (d !== null && r[1] > d + 0.05) p.push(`beat ${n}: clip ${r[0]}-${r[1]} s runs past the ${d} s source`);
    if (x.presenter_size === 'full') p.push(`beat ${n}: B1 says the presenter is full screen but also gives their clip; the clip is shown${b.layout === 'split' ? ' above the presenter' : ''} unless you drop it (clip <video> ${n} none)`);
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
  const words = lines.map(stripTags).join(' ').split(/\s+/).filter(Boolean).length;
  return { text: lines.join('\n'), words, seconds: Math.round((words / WPS) * 10) / 10 };
}

// Instagram caption with the source credit always present; it is never posted by the studio.
export function captionWithCredit(caption, owner, kind = 'video') {
  const c = String(caption ?? '').trim(), h = String(owner ?? '').replace(/^@/, '');
  if (!h || c.toLowerCase().includes('@' + h.toLowerCase())) return c;
  return `${c}${c ? '\n\n' : ''}${kind === 'image' ? 'Photo' : 'Video'}: @${h}`;
}

// The page decides about AI text (settings <client> ai_text=caption|off, else its guide: "AI-generated" or "AI presenter" among the words it
// never uses). Off: the caption says nothing, and the person who posts must switch on the platform's own AI label. Never on the video itself.
const AI_WORDS = /\bAI[- ](?:generated|presenter|text|label)\b/i;
export const aiTextOf = (setting, guide) => (['caption', 'off'].includes(setting) ? setting : (guide?.avoid ?? []).some((a) => AI_WORDS.test(a)) ? 'off' : 'caption');

// The AI line at the end of the caption, or (off) a caption without one.
export function withAiLabel(caption, aiText = 'caption') {
  const c = String(caption ?? '').trim();
  if (aiText === 'off') return c.replace(/[ \t]*(?:\b(?:the |our )?(?:presenter|avatar|host|video|reel) is |\bthis (?:video|reel) is )(?:an )?AI[- ]generated\b[.!]?/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  return /\bAI[- ]generated\b/i.test(c) ? c : `${c}${c ? '\n\n' : ''}Presenter is AI-generated.`;
}

// Word times in any shape ElevenLabs gives them: the first list of { text | w | word, start, end } in the answer. Delivery tags are not words.
export function wordTimes(o) {
  if (Array.isArray(o)) {
    let tag = false;                                          // "[short pause]" comes as two words: out until its closing bracket
    const w = o.map((x) => ({ w: String(x?.w ?? x?.text ?? x?.word ?? '').trim(), start: +x?.start, end: +x?.end, type: x?.type }));
    if (w.length && w.every((x) => Number.isFinite(x.start) && Number.isFinite(x.end)))
      return w.filter((x) => { const t = tag || x.w.startsWith('['); tag = t && !x.w.endsWith(']'); return x.w && !t && (!x.type || x.type === 'word'); }).map(({ w, start, end }) => ({ w, start, end: Math.max(end, start) }));
  }
  if (o && typeof o === 'object') for (const v of Object.values(o)) { const r = wordTimes(v); if (r) return r; }
  return null;
}
