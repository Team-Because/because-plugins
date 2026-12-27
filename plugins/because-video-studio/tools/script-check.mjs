// The news-reporter check of an avatar reel's script, before anyone approves it. The page's own rules (phrases to avoid, the
// sign-off, the order, the length) come from the brief's `guide`; the rules here are general: report, do not sell, never
// pretend to have been there, never claim an outcome. Plain code finds the wording; whether a fact is in the post is read by
// Claude against the frames and the source caption (skills/avatar-reel/references/news-style.md).
// Used by tools/avatar-reel.mjs (check, storyboard).
import { stripTags } from './avatar-brief.mjs';

// Lower case, no punctuation, one space between words and at both ends, so " word " finds whole words in every script.
export const flat = (s) => ` ${String(s ?? '').normalize('NFC').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}\p{N}'@]+/gu, ' ').trim()} `;

const RULES = [
  { type: 'marketing', why: 'sounds like an advertisement', fix: 'say what happened or what the video shows, in plain words',
    find: [/ (?:imagine a|don't miss|do not miss|miss mat|amazing|incredible|unforgettable|magical|world class|state of the art|game changer|one of a kind|once in a lifetime|golden opportunity|holistic|transformative|unlock\w*|nurtur\w*|elevat\w*|sparks? (?:joy|imagination|creativity)|where learning meets|came? (?:alive|to life)|enrol now|admissions? open|book now|hurry) /,
      / (?:शानदार|अद्भुत|बेहतरीन|अविश्वसनीय|यादगार|सुनहरा मौका|मिस मत|ज़रूर आइए|इमैजिन) /] },
  { type: 'contrast', why: 'the "not just X, but Y" line is an advertising pattern', fix: 'keep only what did happen',
    find: [/ (?:not just|not only|more than just|isn't just|aren't just) /, / sirf (?:\S+ ){1,6}(?:nahi|nahin|nahi+n?) /, / सिर्फ़? (?:\S+ ){1,6}(?:नहीं|नही) /] },
  { type: 'first hand', why: 'the presenter was not at the event', fix: 'say who showed it ("their video shows ...") or describe what can be seen',
    find: [/ (?:i|we) (?:visited|went|saw|met|attended|were there|was there|spoke to|asked the) /, / (?:i'm|i am|we're|we are) (?:here|at|standing|live) /, / my (?:child|son|daughter|kids?) /,
      / (?:maine|humne) (?:\S+ ){0,3}(?:dekha|dekhe|dekhi|poocha|pucha|baat ki|visit) /, / (?:main|hum) (?:\S+ ){0,4}(?:gaye|gayi|gaya|pahunche|pahunchi|khade|khadi|maujood) /, / (?:mera|meri|mere) (?:beta|beti|bachcha|bachche|bachchi) /,
      / (?:मैंने|हमने) (?:\S+ ){0,3}(?:देखा|देखे|देखी|पूछा|बात की) /, / (?:मैं|हम) (?:\S+ ){0,4}(?:गए|गई|गया|पहुँचे|पहुंचे|खड़े|खड़ी|मौजूद) /, / (?:मेरा|मेरी|मेरे) (?:बेटा|बेटी|बच्चा|बच्चे|बच्ची) /] },
  { type: 'outcome', why: 'one post does not prove that anyone learned or improved', fix: 'keep what the children did, or say what they got the chance to do',
    find: [/ (?:improv\w*|boost\w*|enhanc\w*|build\w*|develop\w*|strengthen\w*|teach\w*) (?:\S+ ){0,5}(?:skills?|confidence|creativity|imagination|abilit\w*|values) /,
      / (?:skills?|confidence|creativity|imagination) (?:\S+ ){0,3}(?:badh\w*|develop\w*|improv\w*|strong|grow\w*|nikhar\w*) /, / (?:children|kids|students|bachchon ne|bachche) (?:\S+ ){0,3}(?:learned|learnt|seekh gaye|seekh liya|seekha) /,
      / (?:स्किल्स?|कॉन्फ़?िडेंस|आत्मविश्वास|क्रिएटिविटी) (?:\S+ ){0,3}(?:बढ़\S*|विकसित|निखर\S*|डेवलप) /, / (?:बच्चे|बच्चों ने) (?:\S+ ){0,3}(?:सीख गए|सीख लिया|सीखा) /, / विकास /] },
  { type: 'ranking', why: 'it ranks or recommends without evidence', fix: 'take the comparison out',
    find: [/ (?:the best|number one|no 1|better than|top (?:schools?|preschools?)|leading (?:schools?|preschools?)|sabse (?:accha|achha|acchi|best|behtar)|dusre (?:schools?|preschools?) se) /, / (?:सबसे (?:अच्छा|अच्छी|बेहतर|बेस्ट)|नंबर वन|दूसरे स्कूलों से) /] },
  { type: 'corporate', why: 'nobody says this aloud', fix: 'use an ordinary verb',
    find: [/ (?:facilitat\w*|engagement|leverag\w*|experiential|ayojan kiya|ayojit) /, / (?:आयोजन किया|आयोजित) /] },
];
const LOUD = /\[(?:excited|amazed|enthusiastic|playful|proud|impressed)\]/i;
const CTA = / (?:follow (?:karo|kare|karein|kijiye|kariye|us|for|now|@\S+)|(?:like|share|save) (?:karo|kare|karein|kijiye)|link in bio|फ़ॉलो|फॉलो|लाइक|शेयर) /;
// A part of the page's order that its own text calls optional may be left out.
const OPTIONAL = /(?<!\bnot )\boptional\b|\bnot (?:compulsory|mandatory|required)\b|\b(?:if|when)\b[^.;]{0,40}\b(?:support(?:s|ed)?|warrant(?:s|ed)?)\b/i;
const LATIN_ONLY = /hinglish|english/i, INDIC = /[\u0900-\u097F\u0A80-\u0AFF]/;

// The line as a person reads it: `script` when the spoken line is spelled for the voice in another alphabet.
export const readable = (b) => stripTags(b.script ?? b.avatar_says);

// The guide's length in words, from an unhurried voice to the studio's pace (the same numbers B1 writes with).
export const wordRange = ([a, b]) => [Math.round(a * 2.15), Math.round(b * 2.6)];

// ab: the parsed brief with its current lines. Returns [{ beat: n | 'caption' | null, type, line, why, fix }].
export function checkScript(ab, { news = Boolean(ab.guide) } = {}) {
  const g = ab.guide ?? {}, out = [], lines = ab.beats.map(readable);
  const short = (l) => (l.length > 160 ? l.replace(/\s+/g, ' ').slice(0, 157) + '...' : l);
  const add = (beat, type, line, why, fix) => { if (!out.some((x) => x.beat === beat && x.type === type)) out.push({ beat, type, line: short(line), why, fix }); };
  const places = [...lines.map((l, i) => [i + 1, l]), ...ab.beats.flatMap((b, i) => [...(b.captions?.length ? [[i + 1, b.captions.join(' ')]] : []), ...(b.on_screen ? [[i + 1, b.on_screen]] : [])]), ['caption', ab.caption ?? '']];
  for (const [n, l] of places) {
    const hay = flat(l), own = (g.avoid ?? []).filter((a) => flat(a).trim() && hay.includes(flat(a)));
    if (own.length) add(n, 'page rule', l, `the page never says "${own.join('", "')}"`, 'say the plain fact instead');
    if (news) for (const r of RULES) { const m = r.find.map((f) => hay.match(f)).find(Boolean); if (m) add(n, r.type, l, `"${m[0].trim()}": ${r.why}`, r.fix); }
  }
  const last = ab.beats.length, end = lines[last - 1] ?? '';
  if (g.sign_off) {
    if (!flat(end).endsWith(flat(g.sign_off))) add(last, 'sign-off', end, 'the last words are not the page\'s sign-off', `end on exactly: "${g.sign_off}"`);
    // The sign-off itself may be a follow line; any other one, in any beat, is one too many.
    lines.forEach((l, i) => { if (CTA.test(i === last - 1 ? flat(l).replace(flat(g.sign_off), ' ') : flat(l))) add(i + 1, 'sales line', l, 'a follow or share line besides the sign-off', 'take it out; the sign-off is enough'); });
  }
  if (news) {
    ab.beats.forEach((b, i) => { if (i && LOUD.test(b.avatar_says)) add(i + 1, 'delivery', b.avatar_says, 'an excited delivery tag after the hook', 'energy belongs on the hook; here no tag, or [curious] or [confident] once where the meaning asks for it'); });
    const loud = lines.join(' ').match(/!/g)?.length ?? 0;
    const said = lines.flatMap((l) => l.split(/(?<=[.!?।]["'”’)]*)\s+/)).filter((x) => /[\p{L}\p{N}]/u.test(x)), shouted = said.filter((x) => /!["'”’)]*$/.test(x.trim())).length;
    if (loud > 3 || (loud > 1 && shouted > said.length / 2)) add(null, 'delivery', '', `${loud} exclamation marks in ${said.length} sentences`, 'keep them for the hook and the reveal; full stops elsewhere');
  }
  if (g.seconds) {
    const words = lines.join(' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, [lo, hi] = wordRange(g.seconds);
    if (words < lo || words > hi) add(null, 'length', '', `${words} spoken words; ${g.seconds[0]} to ${g.seconds[1]} s fit ${lo} to ${hi}`, words > hi ? 'cut the least useful detail' : 'add one more fact from the post, never filler');
  }
  if (g.format?.length && ab.beats.every((b) => b.parts?.length)) {
    const keys = g.format.map((f) => f.key), order = ab.beats.flatMap((b) => b.parts).filter((p, i, all) => keys.includes(p) && all.indexOf(p) === i);
    // A guide with openings lets the first beat start on any part (a question, a detail), as B1 does; the order counts from there.
    const told = g.openings?.length ? order.filter((p) => !ab.beats[0].parts.includes(p)) : order;
    if (told.some((p, i) => i && keys.indexOf(p) < keys.indexOf(told[i - 1]))) add(null, 'order', '', `the parts run ${order.join(', ')}`, `every story runs ${keys.join(', ')}`);
    const none = g.format.filter((f) => !order.includes(f.key) && !OPTIONAL.test(f.text ?? '')).map((f) => f.key);
    if (none.length && !ab.reporting?.missing?.length) add(null, 'order', '', `left out: ${none.join(', ')}`, 'add it from the post, or say that the post does not give it');
  }
  if (LATIN_ONLY.test(g.captions_language ?? '') && ab.beats.some((b) => INDIC.test((b.captions ?? []).join(' ')))) add(null, 'captions', '', `captions are not in Roman letters (${g.captions_language})`, 'write them in Roman letters');
  // B1's own findings, as long as the words they quote are still in the script.
  const all = flat([...lines, ab.caption].join(' '));
  for (const i of ab.reporting?.check?.issues ?? []) {
    const q = (i.match(/"([^"]+)"/) ?? [])[1];
    if (/^(?:The last words|The reel is|The script has|Wrong order|Left out|Write in Roman|Marketing language)/.test(i)) continue;   // measured again above
    if (!q || all.includes(flat(q))) { const n = q ? lines.findIndex((l) => flat(l).includes(flat(q))) + 1 : 0; out.push({ beat: n || (q ? 'caption' : null), type: 'B1', line: q ?? '', why: i.replace(/"[^"]+"\s*/, '').trim(), fix: 'take it out, or keep only what the post shows' }); }
  }
  return out;
}

export const where = (p) => (p.beat === null ? 'whole script' : p.beat === 'caption' ? 'Instagram caption' : `beat ${p.beat}`);
export const problemLine = (p) => `${where(p)} · ${p.type}: ${p.why}. Fix: ${p.fix}${p.line ? `\n    "${p.line}"` : ''}`;
