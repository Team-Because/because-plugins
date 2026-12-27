// A news page reports, it does not sell (26-12-2026): the page's guide comes from the brief, the general news rules from the plugin,
// every problem line is shown with a fix before the first yes, and each reel of a page keeps the same show.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const TOOLS = join(import.meta.dirname, '..', 'plugins', 'because-video-studio', 'tools');
const load = (f) => import(pathToFileURL(join(TOOLS, f)).href);
const { parseAvatarBrief, wordTimes } = await load('avatar-brief.mjs'), { checkScript, problemLine } = await load('script-check.mjs'), { avatarStoryboardHtml } = await load('avatar-storyboard-page.mjs');

const GUIDE = { voice: 'A local reporter.', format: [{ key: 'what', text: 'what happened' }, { key: 'takeaway', text: 'one question' }, { key: 'sign_off', text: 'the sign-off' }], openings: [], avoid: ['dream campus'],
  sign_off: 'Aise hi khabar ke liye bane rahiye.', seconds: null, language: 'Hinglish', captions_language: 'Hinglish', wear: 'the page T-shirt', checks: '' };
const beat = (t, says, parts, o = {}) => ({ t, avatar_says: says, broll: { use: 'avatar-only', at: null, note: '' }, on_screen: '', parts, from: 'caption', ...o });
const GOOD = [beat([0, 4], 'Sample School mein bachchon ne robot banaye.', ['what']), beat([4, 8], 'School visit par poochhiye, lab kitni baar khulti hai?', ['takeaway']), beat([8, 11], GUIDE.sign_off, ['sign_off'])];
const brief = (beats, extra = {}) => parseAvatarBrief(`Script check: passed. Fine.\nCaption: Robots at Sample School. Video: @sample.school\n\n\`\`\`b1-avatar-brief v1\n${JSON.stringify({ page: 'sample.page', presenter: { heygen_look_id: 'look-1', elevenlabs_voice_id: 'voice-1' },
  presenter_direction: { delivery: 'Calm.', gestures: 'Small.' }, source: { url: 'https://www.instagram.com/reel/S/', owner: 'sample.school', kind: 'video', duration_sec: 14 }, guide: GUIDE, reporting: { opening: '', missing: [], check: null }, beats, ...extra })}\n\`\`\``);
const types = (b, o) => checkScript(b, o).map((p) => `${p.beat} ${p.type}`);

test('the guide, the direction, the parts and B1\'s open facts are read; a brief without a guide is as before', () => {
  const b = brief(GOOD, { reporting: { opening: 'x', missing: ['the date'], check: { issues: [] } } });
  assert.equal(b.guide.sign_off, GUIDE.sign_off); assert.equal(b.direction.delivery, 'Calm.'); assert.deepEqual(b.beats[0].parts, ['what']);
  assert.match(b.script_check, /^passed/); assert.ok(b.ask.some((a) => /the date/.test(a)));
  const old = brief(GOOD, { guide: undefined });
  assert.equal(old.guide, undefined); assert.deepEqual(checkScript(old), []);
});

test('a plain report passes; marketing, first hand, outcome, ranking, sign-off, order and the page\'s own phrases are found, each with a fix', () => {
  assert.deepEqual(types(brief(GOOD)), []);
  const one = (says) => types(brief([{ ...GOOD[0], avatar_says: says }, ...GOOD.slice(1)]));
  assert.deepEqual(one('Imagine a school where every day is magic.'), ['1 marketing']);
  assert.deepEqual(one('Yahan sirf padhai nahi, masti bhi hai.'), ['1 contrast']);
  assert.deepEqual(one('Maine khud dekha, bachche robot bana rahe the.'), ['1 first hand']);
  assert.deepEqual(one('मैंने देखा, बच्चे रोबोट बना रहे थे।'), ['1 first hand']);
  assert.deepEqual(one('Robots build problem solving skills in children.'), ['1 outcome']);
  assert.deepEqual(one('Ye sabse achha school hai.'), ['1 ranking']);
  assert.deepEqual(one('Dream campus mein robots bane.'), ['1 page rule']);
  assert.deepEqual(one('[excited] Sample School mein robots bane.'), [], 'energy on the hook is fine');
  assert.deepEqual(one('Bachchon ko robot banane ka mauka mila.'), [], 'an opportunity is not an outcome');
  assert.deepEqual(types(brief([...GOOD.slice(0, 2), { ...GOOD[2], avatar_says: 'Follow karo for more.' }])), ['3 sign-off', '3 sales line']);
  assert.deepEqual(types(brief([GOOD[1], GOOD[0], GOOD[2]].map((b, i) => ({ ...b, t: [i * 4, i * 4 + 4] })))), ['null order']);
  const asks = brief([GOOD[1], GOOD[0], GOOD[2]].map((b, i) => ({ ...b, t: [i * 4, i * 4 + 4] })), { guide: { ...GUIDE, openings: [{ key: 'question_first', text: 'a question' }] } });
  assert.deepEqual(types(asks), [], 'a page that may open on a question is not out of order');
  assert.equal(brief(GOOD, { guide: { ...GUIDE, avoid: Array.from({ length: 150 }, (_, i) => `phrase ${i}`) } }).guide.avoid.length, 150, 'every phrase B1 can save is kept');
  for (const p of checkScript(brief([{ ...GOOD[0], avatar_says: 'An amazing day!' }, ...GOOD.slice(1)]))) assert.match(problemLine(p), /Fix: \S/);
  assert.deepEqual(types(brief(GOOD), { news: false }), []);
  const b1 = { reporting: { missing: [], check: { issues: ['Not in the post: "robot banaye" (not shown)', 'Not in the post: "gone now" (old line)'] } } };
  assert.deepEqual(types(brief(GOOD, b1)), ['1 B1'], 'B1\'s finding stays only while its words are in the script');
});

test('a lively page: a hook with energy, a reveal, a statement and a follow sign-off pass; energy later, a second follow line and shouting do not', () => {
  const guide = { ...GUIDE, sign_off: 'Aisi khabar ke liye follow kijiye Sample Page.', seconds: [14, 24], format: [{ key: 'hook', text: 'a short true hook' }, { key: 'reveal', text: 'the place and the event' }, { key: 'what', text: 'what happened' },
    { key: 'insight', text: 'one short insight, only when it is supported by the post' }, { key: 'sign_off', text: 'the follow line' }] };
  const NEW = [beat([0, 3], '[excited] School mein robots ki race!', ['hook']), beat([3, 7], 'Ji haan! Sample School mein hua Robot Day.', ['reveal']), beat([7, 12], 'Bachchon ne chhote robots jode, unhe track par chalaya aur apni team ka naam bhi rakha.', ['what']),
    beat([12, 16], 'Aise din par bachchon ko khud banakar dekhne ka mauka milta hai.', ['insight']), beat([16, 19], guide.sign_off, ['sign_off'])];
  const run = (beats, g = {}) => types(brief(beats, { guide: { ...guide, ...g } })), say = (n, says) => NEW.map((b, i) => (i === n - 1 ? { ...b, avatar_says: says } : b));
  assert.deepEqual(run(NEW), []);
  assert.deepEqual(run(say(3, `[excited] ${NEW[2].avatar_says}`)), ['3 delivery']);
  assert.deepEqual(run(say(4, `${NEW[3].avatar_says} Follow karo!`)), ['4 sales line']);
  assert.deepEqual(run(say(5, `Share kijiye. ${guide.sign_off}`)), ['5 sales line'], 'beside the sign-off in the last line too');
  assert.deepEqual(run(say(3, NEW[2].avatar_says.replace('.', '!'))), [], 'three are fine');
  assert.deepEqual(run(say(3, 'Bachchon ne robots jode! Unhe track par chalaya! Apni team ka naam bhi rakha.')), ['null delivery'], 'four are not');
  assert.deepEqual(types(brief([{ ...GOOD[0], avatar_says: 'Robots! Sample School mein!' }, ...GOOD.slice(1)])), [], 'half of the sentences is fine');
  assert.deepEqual(types(brief([{ ...GOOD[0], avatar_says: 'Robots! Race! Sample School mein!' }, ...GOOD.slice(1)])), ['null delivery'], 'more than half is not');
  const four = NEW.filter((b) => b.parts[0] !== 'insight'), text = (t) => ({ seconds: null, format: guide.format.map((f) => (f.key === 'insight' ? { ...f, text: t } : f)) });
  for (const t of ['an insight if warranted', 'optional: an insight', 'an insight, not compulsory']) assert.deepEqual(run(four, text(t)), [], t);
  for (const t of ['one short insight', 'an insight, not optional']) assert.deepEqual(run(four, text(t)), ['null order'], t);
  const { fix } = checkScript(brief([{ ...GOOD[0], avatar_says: 'Robots build problem solving skills.' }, ...GOOD.slice(1)]))[0];
  assert.match(fix, /got the chance to do/); assert.doesNotMatch(fix, /question/);
});

test('check, a fixed line with its reason on the storyboard, a voice spelling that keeps the readable line, and one show for every reel', () => {
  const S = mkdtempSync(join(tmpdir(), 'an-')), V = 'clients/p/videos/v', docs = join(S, V, 'docs');
  cpSync(TOOLS, join(S, 'tools'), { recursive: true }); mkdirSync(docs, { recursive: true });
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  const ab = { client: 'p', slug: 'v', ...brief([{ ...GOOD[0], avatar_says: 'An amazing day at Sample School.' }, ...GOOD.slice(1)]) };
  writeFileSync(join(docs, 'avatar-brief.json'), JSON.stringify(ab));
  assert.match(cli('check', V).stdout, /1 line\(s\) to fix[\s\S]*beat 1 · marketing[\s\S]*Fix: /);
  const words = join(S, 'w.json'), put = (r) => { writeFileSync(words, JSON.stringify(r)); return cli('words', V, words); };
  assert.match(put([{ beat: 1, says: 'सैंपल स्कूल में बच्चों ने रोबोट बनाए।' }]).stderr, /add "script"/, 'the checked line can never be lost in another alphabet');
  assert.equal(put([{ beat: 1, says: 'सैंपल स्कूल में बच्चों ने रोबोट बनाए।', script: GOOD[0].avatar_says, captions: ['Bachchon ne', 'robot banaye'] }]).status, 0);
  const out = cli('check', V).stdout;
  assert.match(out, /changed {2}beat 1: "An amazing day[^"]*" -> "Sample School mein[^"]*" {2}\("amazing"/); assert.match(out, /nothing breaks/);
  assert.equal(JSON.parse(cli('voice', V).stdout).delivery, 'Calm.');
  // the show format: saved with the first price yes, not touched by a page that is not a news page
  const sb = { client: 'p', slug: 'v', news: true, layout: 'split', blank_end: true, captions_language: 'Hinglish', avatar: { id: 'look-1' }, voice: { id: 'voice-1', provider: 'heygen' }, beats: [{ says: 'x' }], script: { seconds: 3, text: 'x' } };
  writeFileSync(join(docs, 'storyboard.json'), JSON.stringify(sb));
  assert.match(cli('approve', V, '--price', 'x').stdout, /show format/);
  const show = JSON.parse(readFileSync(join(S, 'clients', 'p', 'avatar.json'), 'utf8')).show;
  assert.deepEqual([show.look, show.voice, show.layout], ['look-1', 'voice-1', 'split']);
  assert.equal(JSON.parse(cli('settings', 'p', 'show=reset').stdout.replace(/\nmissing[\s\S]*/, '')).show, undefined);
  const html = avatarStoryboardHtml({ ...sb, page: 'sample.page', beats: [{ n: 1, t: [0, 3], layout: 'avatar-only', says: 'y', script: 'x', captions: ['x'] }], script_check: { problems: [{ where: 'beat 1', why: 'sounds like an ad', fix: 'say the fact', line: 'x' }], fixed: [{ beat: 1, before: 'old', after: 'x', why: 'not shown' }] } });
  for (const t of ['say the fact', '<s>old</s>', 'not shown', 'End card', '@sample.page', 'Spelled for the voice']) assert.ok(html.includes(t), t);
});

test('a voice cue of several words is not a spoken word', () => {
  const w = ['[calm,', 'slow]', 'Namaste', '[short', 'pause]', 'aap'].map((text, i) => ({ text, start: i, end: i + 0.5 }));
  assert.deepEqual(wordTimes(w).map((x) => x.w), ['Namaste', 'aap']);
});

// 26-12-2026: B1 read a phone held to a cheek as bubble play. A fact that rests on the picture alone is looked at on stills first.
const { stillTimes } = await load('avatar-seen.mjs');
test('stills: at B1\'s moment, just before and just after, inside the video; a time that is not in it gives none', () => {
  assert.deepEqual(stillTimes('17-18', 29), [16.4, 17, 18, 18.6]);
  assert.deepEqual(stillTimes('1:02-65', 90), [61.4, 62, 63.5, 65, 65.6]);
  assert.deepEqual(stillTimes('0', 29), [0, 0.6]);
  assert.deepEqual([stillTimes('', 29), stillTimes('90-95', 29)], [[], []]);
});

test('a fact seen only in the picture: nothing is voiced or approved until it is seen on a still, or out of every line', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 }, () => {
  const S = mkdtempSync(join(tmpdir(), 'as-')), V = 'clients/p/videos/v', docs = join(S, V, 'docs');
  cpSync(TOOLS, join(S, 'tools'), { recursive: true }); for (const d of [docs, join(S, V, 'source'), join(S, 'clients', 'p')]) mkdirSync(d, { recursive: true });
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  const BUBBLES = 'Sample School mein bachchon ne bubble play kiya.', seen = [{ at: '3-4', line: BUBBLES, fact: 'bubble play', shows: 'a bubble wand' }, { at: 6, line: GOOD[1].avatar_says, fact: 'a lab', shows: 'a room with tables' }];
  const ab = { client: 'p', slug: 'v', ...brief([{ ...GOOD[0], avatar_says: BUBBLES, on_screen: 'Bubble play' }, ...GOOD.slice(1)], { reporting: { opening: '', missing: [], check: null, seen } }) };
  assert.equal(ab.reporting.seen.length, 2); assert.equal(brief(GOOD).reporting.seen, undefined, 'an old brief stays as it was');
  writeFileSync(join(docs, 'avatar-brief.json'), JSON.stringify(ab)); writeFileSync(join(docs, 'source.json'), '{"duration":8}');
  assert.equal(cli('voice', V).status, 0, 'a reel without seen.json works as before');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=270x480:d=8:r=10', join(S, V, 'source', 'source.mp4')]).status, 0);
  const start = `import { startSeen } from './tools/avatar-seen.mjs'; import { readFileSync } from 'node:fs'; startSeen('${V}', JSON.parse(readFileSync('${V}/docs/avatar-brief.json')).reporting.seen, 8);`;
  assert.equal(spawnSync(process.execPath, ['--input-type=module', '-e', start], { cwd: S }).status, 0);
  assert.match(cli('voice', V).stderr, /The voice waits: 2 fact/);
  assert.match(cli('seen', V, '1', 'yes', '--note', 'x').stderr, /--still/); assert.match(cli('seen', V, '1', 'no').stderr, /--note/);
  assert.equal(cli('seen', V, '2', 'yes', '--still', '2', '--note', 'a room with lab tables').status, 2);
  cli('seen', V, '1', 'no', '--note', 'a phone held to a cheek');
  assert.match(cli('voice', V).stderr, /1 fact[\s\S]*bubble play": NOT THERE: a phone/);
  assert.match(cli('seen', V, '1', 'out').stderr, /still in the script/);
  const w = join(S, 'w.json'), put = (r) => { writeFileSync(w, JSON.stringify(r)); return cli('words', V, w); };
  put([{ beat: 1, says: GOOD[0].avatar_says, on_screen: 'Robots' }]);
  assert.equal(cli('voice', V).status, 1, 'a changed line is not enough: someone says the fact is out');
  assert.equal(cli('seen', V, '1', 'out').status, 0); assert.equal(cli('voice', V).status, 0);
  put([{ beat: 'caption', text: `${BUBBLES} Video: @sample.school` }]);
  assert.equal(cli('voice', V).status, 1, 'back in the Instagram caption: it stops again');
  put([{ beat: 'caption', text: 'Robots. Video: @sample.school' }]);
  // a yes given before the fact fell does not hold
  const sb = { client: 'p', slug: 'v', layout: 'split', avatar: { id: 'l' }, voice: { id: 'v', provider: 'heygen' }, beats: [{ says: 'x' }], script: { seconds: 3, text: 'x' } };
  writeFileSync(join(docs, 'storyboard.json'), JSON.stringify(sb));
  assert.equal(cli('approve', V, '--price', 'x').status, 0); assert.equal(cli('script', V).status, 0);
  cli('seen', V, '2', 'no', '--note', 'an empty room');
  assert.equal(cli('script', V).status, 3); assert.match(cli('approve', V, '--price', 'x').stderr, /stills do not show \(a lab\)/); assert.match(cli('approve', V, '--plan').stderr, /stills do not show/);
  cli('seen', V, '2', '--at', '1-2'); assert.match(cli('voice', V).stderr, /not looked at yet[^\n]*0\.4 s/, 'new stills need a new look');
  const html = avatarStoryboardHtml({ ...sb, page: 'p', beats: [], seen: [{ n: 1, fact: 'bubble play', b1: 'a bubble wand', note: 'a phone', state: 'no', still: null, stills: [{ t: 3, file: '01-1.jpg' }] }] });
  for (const x of ['NOT in the picture', 'a phone', 'seen-01-1.jpg', '3.0 s']) assert.ok(html.includes(x), x);
});
