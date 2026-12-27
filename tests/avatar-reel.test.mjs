// An avatar-led reel from a B1 Pages brief (`b1-avatar-brief v1`): the parser reads the whole message (readable part and
// JSON block), clip ranges are checked against the real source, the storyboard page shows the exact lines, and the paid
// HeyGen render is refused until the storyboard is approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const TOOLS = join(import.meta.dirname, '..', 'plugins', 'because-video-studio', 'tools');
const A = await import(pathToFileURL(join(TOOLS, 'avatar-brief.mjs')).href);
const B = await import(pathToFileURL(join(TOOLS, 'b1-brief.mjs')).href);

const BRIEF = `Make an avatar-led reel for @sample.page (Sample Page).

The news: A school opens a new lab
Why we chose it: parents ask about labs
Our angle: what a real lab changes
How ours differs from their post: we explain, they announce
Presenter (HeyGen avatar): a warm teacher
Source post (our B-roll, credit it): https://www.instagram.com/reel/SRC1/ (@sample.school)

Script, beat by beat:
- 0:00-0:04  [presenter only] "Naya lab? Chalo dekhte hain."

Caption: A new lab.
What to look for when you visit.
Collab: invite @sample.school to post it with us.

The Video Studio and the editor decide the final storyboard and may change the script.

\`\`\`b1-avatar-brief v1
{
  "page": "sample.page",
  "avatar": "a warm teacher",
  "source": {"url": "https://www.instagram.com/reel/SRC1/", "owner": "sample.school", "kind": "video", "duration_sec": 14},
  "beats": [
    {"t": [0, 4], "avatar_says": "Naya lab? Chalo dekhte hain.", "broll": {"use": "avatar-only", "at": null, "note": ""}, "on_screen": ""},
    {"t": [4, 10], "avatar_says": "Yeh hai unka lab.", "broll": {"use": "source-clip", "at": "0:02-0:08", "note": "the benches"}, "on_screen": "New lab"},
    {"t": [10, 16], "avatar_says": "Aur yeh microscope.", "broll": {"use": "source-clip", "at": "12-18s", "note": "a microscope"}, "on_screen": ""},
    {"t": [16, 20], "avatar_says": "Zaroor dekhna.", "broll": {"use": "something-new", "at": "1-2s"}, "on_screen": ""}
  ]
}
\`\`\`

B1's copy of their video (link works for 7 days): https://storage.example.com/pages/SRC1.mp4?token=x`;

test('the parser reads the readable part and the JSON block', () => {
  const b = A.parseAvatarBrief(BRIEF);
  assert.equal(b.page, 'sample.page');
  assert.equal(b.source.owner, 'sample.school');
  assert.equal(b.source.duration_sec, 14);
  assert.equal(b.news, 'A school opens a new lab');
  assert.equal(b.angle, 'what a real lab changes');
  assert.equal(b.caption, 'A new lab.\nWhat to look for when you visit.');
  assert.equal(b.collab, 'invite @sample.school to post it with us.');
  assert.equal(b.file_url, 'https://storage.example.com/pages/SRC1.mp4?token=x');
  assert.equal(b.beats.length, 4);
  assert.deepEqual(b.beats[1].range, [2, 8]);
  assert.equal(b.beats[1].on_screen, 'New lab');
  assert.equal(b.beats[3].use, 'avatar-only', 'an unknown use becomes presenter only');
  assert.equal(b.beats[3].at, null);
  assert.equal(b.caption_only, false);
  assert.equal(b.presenter, undefined, 'old briefs still use local settings');
});

test('Pages presenter IDs keep the group, exact look and ElevenLabs voice distinct, including cleared IDs', () => {
  const presenter = { heygen_group_id: 'group-1', heygen_look_id: 'look-1', elevenlabs_voice_id: 'voice-1' };
  const parse = (p) => A.parseAvatarBrief(BRIEF.replace('"page":', `"presenter": ${JSON.stringify(p)}, "page":`));
  assert.deepEqual(parse(presenter).presenter, presenter);
  const cleared = { heygen_group_id: null, heygen_look_id: null, elevenlabs_voice_id: null };
  assert.deepEqual(parse(cleared).presenter, cleared);
});

test('problems: a clip past the end of the source, and a caption without the credit', () => {
  const b = A.parseAvatarBrief(BRIEF);
  assert.ok(b.problems.some((p) => /beat 3: clip 12-18 s runs past the 14 s source/.test(p)), b.problems.join('\n'));
  assert.ok(b.problems.some((p) => /does not credit @sample\.school/.test(p)));
  assert.equal(A.captionWithCredit(b.caption, b.source.owner), 'A new lab.\nWhat to look for when you visit.\n\nVideo: @sample.school');
  assert.equal(A.captionWithCredit('Thanks @Sample.School', 'sample.school'), 'Thanks @Sample.School');
});

test('a brief written from the caption is marked, so every clip time is checked', () => {
  assert.equal(A.parseAvatarBrief(BRIEF + '\n\nB1 wrote this brief from the caption only; it did not watch the video.').caption_only, true);
  assert.equal(A.parseAvatarBrief(BRIEF.replace('"duration_sec": 14', '"duration_sec": null')).caption_only, true);
});

test('not an avatar brief: no marker, a References brief, or no beats', () => {
  assert.equal(A.parseAvatarBrief('make a reel like https://www.instagram.com/reel/X/'), null);
  assert.equal(A.parseAvatarBrief('b1-storyboard v1\nclient: X\nbeats:\n- t: [0, 4]\n  role: r\n'), null);
  assert.equal(A.parseAvatarBrief('```b1-avatar-brief v1\n{"page": "p", "beats": []}\n```'), null);
  assert.equal(B.parseBrief(BRIEF), null, 'the References parser leaves an avatar brief alone');
});

test('clip ranges: written forms, and checked against the real length', () => {
  assert.deepEqual(A.parseRange('3-6s'), [3, 6]);
  assert.deepEqual(A.parseRange('3s – 6.5s'), [3, 6.5]);
  assert.deepEqual(A.parseRange('0:03 to 0:09'), [3, 9]);
  assert.equal(A.parseRange('(pick the best part)'), null);
  assert.deepEqual(A.fitRange([3, 9], 14), { ok: true, range: [3, 9] });
  assert.deepEqual(A.fitRange([12, 18], 14), { ok: true, range: [12, 14], trimmed: true });
  assert.equal(A.fitRange([15, 18], 14).ok, false);
  assert.equal(A.fitRange([13.8, 18], 14).ok, false);
  assert.equal(A.script([{ avatar_says: 'one two three' }, { avatar_says: 'four' }]).words, 4);
});

test('the storyboard page shows the exact lines, where the presenter is, the clip in and out, and the credit', async () => {
  const { avatarStoryboardHtml } = await import(pathToFileURL(join(TOOLS, 'avatar-storyboard-page.mjs')).href);
  const html = avatarStoryboardHtml({ page: 'sample.page', avatar: { name: 'Teacher A' }, voice: { name: 'Warm' }, source: { owner: 'sample.school' },
    angle: 'a', caption: 'Caption <b>\n\nVideo: @sample.school', script: { seconds: 9.2, words: 24 }, beats: [
      { n: 1, t: [0, 4], layout: 'avatar-only', says: 'Naya lab?', clip: null, on_screen: '' },
      { n: 2, t: [4, 10], layout: 'source-clip', says: 'Yeh hai.', clip: [2, 8], on_screen: 'New lab', clipVideo: 'clip-02.mp4', clipImg: 'clip-02.jpg' },
      { n: 3, t: [10, 16], layout: 'avatar-only', says: 'Aur yeh.', clip: null, dropped: 'B1 asked for their clip 12-18s: not in the source, so the presenter shows', on_screen: '' },
      { n: 4, t: [16, 20], layout: 'design', says: 'Zaroor.', clip: null, on_screen: 'Ask to see the lab' }] });
  assert.match(html, /“Naya lab\?”/);
  assert.match(html, /Presenter on screen/);
  assert.match(html, /<video src="clip-02\.mp4" poster="clip-02\.jpg" muted loop autoplay playsinline>/);
  assert.match(html, /Source 2\.0 → 8\.0 s/);
  assert.match(html, /<p class="words">New lab<\/p>/);
  assert.match(html, /Video: @sample\.school/);
  assert.match(html, /B1 asked for their clip 12-18s/);
  assert.match(html, /class="ph design"><b>Ask to see the lab/);
  assert.match(html, /Caption &lt;b&gt;/);
  assert.match(html, /about 9\.2 s/);
  assert.match(html, /not posted by the studio/);
});

// The approval gate, end to end on the command line, with no media: a studio folder with a finished storyboard.
test('the HeyGen inputs are refused until this storyboard is approved, and a changed storyboard needs a new yes', () => {
  const S = mkdtempSync(join(tmpdir(), 'av-')), vd = join(S, 'clients', 'p', 'videos', 'v');
  cpSync(TOOLS, join(S, 'tools'), { recursive: true });
  mkdirSync(join(vd, 'docs'), { recursive: true });
  writeFileSync(join(S, 'clients', 'p', 'avatar.json'), JSON.stringify({ instagram: 'p', heygen: { avatar_id: 'a1', voice_id: 'v1', voice_route: 'heygen' } }));
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v' }));
  const sb = { client: 'p', avatar: { id: 'a1' }, voice: { id: 'v1' }, beats: [{ says: 'Hello there.' }], script: { seconds: 1 } };
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify(sb));
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  let r = cli('script', 'clients/p/videos/v');
  assert.equal(r.status, 3); assert.match(r.stderr, /Not approved/);
  r = cli('approve', 'clients/p/videos/v');
  assert.equal(r.status, 1); assert.match(r.stderr, /name the HeyGen price/);
  assert.equal(cli('approve', 'clients/p/videos/v', '--price', 'test').status, 0);
  r = cli('script', 'clients/p/videos/v');
  assert.equal(r.status, 0, r.stderr); assert.equal(JSON.parse(r.stdout).script, 'Hello there.');
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify({ ...sb, beats: [{ says: 'Changed.' }] }));
  assert.equal(cli('script', 'clients/p/videos/v').status, 3);
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify({
    ...sb, avatar: { id: 'look-1' }, voice: { id: 'voice-1', provider: 'elevenlabs' },
  }));
  assert.equal(cli('script', 'clients/p/videos/v').status, 3);
  r = cli('approve', 'clients/p/videos/v', '--price', 'test');
  assert.equal(r.status, 1); assert.match(r.stderr, /the finished voice file/);
  mkdirSync(join(vd, 'heygen'), { recursive: true }); writeFileSync(join(vd, 'heygen', 'voice.mp3'), 'take 2');
  const audio = { file: 'clients/p/videos/v/heygen/voice.mp3', sha: createHash('sha256').update('take 2').digest('hex').slice(0, 16), seconds: 1.2 };
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify({ ...sb, avatar: { id: 'look-1' }, voice: { id: 'voice-1', provider: 'elevenlabs', audio } }));
  assert.equal(cli('approve', 'clients/p/videos/v', '--price', '12 credits').status, 0);
  const inputs = JSON.parse(cli('script', 'clients/p/videos/v').stdout);
  assert.equal(inputs.avatar_id, 'look-1');
  assert.equal(inputs.audio_file, audio.file);
  assert.equal(inputs.approved_price, '12 credits');
  assert.equal(inputs.script, undefined, 'HeyGen never speaks the script itself');
  assert.equal(inputs.voice_id, undefined, 'the ElevenLabs ID is never a HeyGen voice ID');
  writeFileSync(join(vd, 'heygen', 'voice.mp3'), 'take 3');
  assert.equal(cli('script', 'clients/p/videos/v').status, 3, 'a swapped voice needs a new yes');
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify(sb));
  r = cli('cut', 'clients/p/videos/v');
  assert.equal(r.status, 1); assert.match(r.stderr, /not approved/);
});

const py = process.platform === 'win32' ? 'python' : 'python3';
test('beats are found in the presenter speech; another script is spread by length', () => {
  const code = `import importlib.util, json, sys
s = importlib.util.spec_from_file_location('m', sys.argv[1]); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
heard = [{'w': w, 'start': 0.5 + i * 0.4, 'end': 0.8 + i * 0.4} for i, w in enumerate('hello there this is the lab'.split())]
a = m.align(['Hello there.', 'This is the lab.'], heard, 4.0)
b = m.align(['Naya lab?', 'Chalo dekhte hain.'], [{'w': 'नया', 'start': 0.5, 'end': 0.8}, {'w': 'लैब', 'start': 0.9, 'end': 1.2}], 3.0)
print(json.dumps({'a': a[0], 'aw': [w['w'] for w in a[1]], 'am': a[2], 'b': b[0], 'bm': b[2]}))`;
  const r = spawnSync(py, ['-c', code, join(TOOLS, 'avatar-media.py')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o.am, 'matched');
  assert.deepEqual(o.a, [[0, 1.25], [1.25, 4]], "the cut sits in the gap between the two lines");
  assert.deepEqual(o.aw, ['Hello', 'there.', 'This', 'is', 'the', 'lab.'], 'captions keep the script spelling');
  assert.equal(o.bm, 'spread');
  assert.equal(o.b[0][0], 0); assert.equal(o.b[1][1], 3);
});

test('delivery tags are never counted or shown; several clip ranges; caption phrases; what the brief left out', () => {
  assert.equal(A.stripTags('[excited] एडमिशन तो मिलेगा! [curious] पर कैसे?'), 'एडमिशन तो मिलेगा! पर कैसे?');
  assert.equal(A.script([{ avatar_says: '[curious] one two [very excited] three' }]).words, 3);
  assert.deepEqual(A.parseRanges('4-5.8, 7.5-9.8s'), [[4, 5.8], [7.5, 9.8]]);
  assert.equal(A.parseRanges('4-5,nope'), null);
  assert.deepEqual(A.captionChunks('The children ran a repair cafe this week. Forty toys!'), ['The children ran a repair', 'cafe this week.', 'Forty toys!']);
  assert.ok(A.isLatin('Don’t throw it…') && !A.isLatin('खिलौना') && !A.isLatin('રમકડાં'));
  assert.deepEqual(A.parseAvatarBrief(BRIEF).ask, ['spoken language', 'permission to reuse the source clip']);
  const full = A.parseAvatarBrief(BRIEF.replace('Caption:', 'Watched: no, only the caption.\nLanguage: Hinglish speech, English captions.\nPermission: owner agreed by message\nCaption:'));
  assert.deepEqual(full.ask, []); assert.equal(full.language, 'Hinglish speech, English captions.'); assert.equal(full.caption_only, true);
  assert.equal(A.withAiLabel('A lab.'), 'A lab.\n\nPresenter is AI-generated.');
  assert.equal(A.withAiLabel('A lab. Presenter is AI-generated.'), 'A lab. Presenter is AI-generated.');
});

test('AI text follows the page: its setting first, then its guide; off leaves the credit and takes only the AI line out', () => {
  assert.equal(A.aiTextOf(undefined, null), 'caption');
  assert.equal(A.aiTextOf(undefined, { avoid: ['magical', 'Presenter is AI-generated'] }), 'off');
  assert.equal(A.aiTextOf('caption', { avoid: ['AI presenter'] }), 'caption', 'the setting wins');
  assert.equal(A.aiTextOf(undefined, { avoid: ['AI revolution'] }), 'caption', 'an ordinary phrase about AI is not this rule');
  assert.equal(A.withAiLabel('A lab.\n\nVideo: @lab\n\nPresenter is AI-generated.\n\n#lab', 'off'), 'A lab.\n\nVideo: @lab\n\n#lab');
  assert.equal(A.withAiLabel('Children learn how AI-generated art works.', 'off'), 'Children learn how AI-generated art works.', 'news about AI stays');
});

test('settings: the finished-voice route is the default, HeyGen speech only on purpose, and a missing voice is asked for', () => {
  const S = mkdtempSync(join(tmpdir(), 'as-')), vd = join(S, 'clients', 'p', 'videos', 'v');
  cpSync(TOOLS, join(S, 'tools'), { recursive: true }); mkdirSync(join(vd, 'docs'), { recursive: true });
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  let r = cli('settings', 'p', 'avatar_id=a1', 'voice_id=v1', 'layout=split');
  assert.equal(r.status, 2); assert.match(r.stdout, /missing: elevenlabs_voice_id/);
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v', source: {}, beats: [{ t: [0, 3], avatar_says: '[curious] Hello there.', use: 'avatar-only', on_screen: '' }] }));
  writeFileSync(join(vd, 'docs', 'clips.json'), JSON.stringify([{ beat: 1, use: 'avatar-only', status: 'no clip' }]));
  r = cli('storyboard', 'clients/p/videos/v', '--no-open');
  assert.equal(r.status, 1); assert.match(r.stderr, /ask for the ElevenLabs voice ID or a finished MP3/);
  assert.equal(cli('settings', 'p', 'voice_route=heygen').status, 0, 'the old route still works when chosen');
  assert.equal(cli('settings', 'p', 'voice_route=mp3', 'elevenlabs_voice_id=e1').status, 0);
  assert.match(JSON.parse(cli('voice', 'clients/p/videos/v').stdout).text, /^\[curious\] Hello/);
  for (const bad of ['layout=diagonal', 'voice_route=x', 'engine=x', 'split_shift=abc']) assert.equal(cli('settings', 'p', bad).status, 1, bad);
  writeFileSync(join(S, 'w.json'), '\ufeff' + JSON.stringify([{ beat: 1, says: 'नमस्ते', captions: ['Hello'] }]));
  assert.equal(cli('words', 'clients/p/videos/v', 'w.json').status, 0);
  assert.equal(JSON.parse(cli('voice', 'clients/p/videos/v').stdout).text, 'नमस्ते');
});

test('the storyboard page shows a split-screen beat as their clip over the presenter, with the captions and the voice', async () => {
  const { avatarStoryboardHtml } = await import(pathToFileURL(join(TOOLS, 'avatar-storyboard-page.mjs')).href);
  const html = avatarStoryboardHtml({ page: 'p', layout: 'split', avatar: { name: 'A' }, voice: { name: 'V' }, voiceFile: 'voice.mp3', source: { owner: 'o' }, caption: 'c', notes: ['a <note>'],
    script: { seconds: 5, words: 4 }, presenterImg: 'look.jpg', logoImg: 'logo.png', beats: [
      { n: 1, t: [0, 3], layout: 'source-clip', says: 'Hi.', clip: [1, 2], clips: [[1, 2], [4, 5.5]], captions: ['Hello', 'there'], on_screen: 'x', clipVideo: 'clip-01.mp4' },
      { n: 2, t: [3, 5], layout: 'design', says: 'Follow us.', clip: null, on_screen: 'Follow' }] });
  assert.match(html, /class="frame split"><div class="up"><video src="clip-01\.mp4".*<div class="low"><img src="look\.jpg"/s);
  assert.match(html, /Source 1\.0 → 2\.0, 4\.0 → 5\.5 s/); assert.match(html, /<p class="pill">Hello<\/p>/);
  assert.match(html, /<audio controls src="voice\.mp3">/); assert.match(html, /a &lt;note&gt;/); assert.match(html, /<img src="logo\.png"/);
});

test('split screen timing: hook full, clips split, one full question, the card on "follow", no caption during a slide', () => {
  const code = `import json, sys
sys.path.insert(0, sys.argv[1]); import avatar_split as S
b = [{'n': 1, 'layout': 'avatar-only', 'captions': ['Seen this?']}, {'n': 2, 'layout': 'source-clip', 'clips': [[4, 6], [9, 11]], 'captions': ['Kids fixed', 'forty toys']},
     {'n': 3, 'layout': 'avatar-only', 'captions': ['The cutest part?']}, {'n': 4, 'layout': 'source-clip', 'clips': [[20, 22]], 'captions': ['A big hug']}, {'n': 5, 'layout': 'design', 'captions': ['For more, follow us']}]
spans = [(0, 3), (3, 6.8), (6.8, 9.2), (9.2, 11), (11, 13)]
says = ['Seen this?', 'x y z w', 'The cutest part?', 'p q r', 'For more, follow us']
words = [[{'w': w, 'start': round(s + 0.05 + (e - s - 0.2) * k / len(t.split()), 3), 'end': round(s + (e - s - 0.2) * (k + 1) / len(t.split()), 3)} for k, w in enumerate(t.split())] for t, (s, e) in zip(says, spans)]
p = S.plan(b, spans, words, 13.2); m = S.slides(p['segs']); c = S.captions(b, spans, words, p)
short = S.plan([{'n': 1, 'layout': 'source-clip', 'clips': [[0, 1]]}], [(0, 4)], [[]], 4)
ev = lambda t: eval(S.curve(m).replace('t-(', 'T-(').replace('clip(', 'cl('), {'T': t, 'cl': lambda x, a, z: min(max(x, a), z)})
print(json.dumps({'p': p, 'm': m, 'c': c, 'short': short, 's': [ev(t) for t in (1, 3, 3.2, 3.4, 5, 7.3, 9.7)]}))`;
  const r = spawnSync(py, ['-c', code, TOOLS], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.p.segs.map((s) => s[2]), ['full', 'split', 'full', 'split', 'full', 'card']);
  assert.deepEqual(o.m, [[3, 1], [6.8, -1], [9.2, 1], [11, -1]]);
  o.s.forEach((v, i) => assert.ok(Math.abs(v - [0, 0, 0.5, 1, 1, 0, 1][i]) < 1e-6, `slide ${i}: ${v}`));
  assert.ok(o.p.segs[5][0] > 11.8, 'the card waits for the word follow'); assert.ok(o.p.end >= 12.8 + 1.5 - 0.01, 'the card stays after the last word');
  for (const [a, z, x] of o.c) for (const [t] of o.m) assert.ok(z <= t + 0.001 || a >= t + 0.399, `"${x}" ${a}-${z} shows during the slide at ${t}`);
  assert.ok(o.c.every(([, z]) => z <= o.p.segs[5][0] + 0.001), 'no caption on the logo card');
  assert.deepEqual(o.short.segs.map((s) => s[2]), ['split', 'full'], 'clips far too short: the presenter takes the rest');
  assert.ok(o.p.shots.every((s) => s.dur <= s.out - s.in + 1.2));
});

test('a brief line that says "missing" or "not confirmed" is asked for, never read as an answer', () => {
  const lines = (o) => BRIEF.replace('Caption:', `${Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('\n')}\nCaption:`);
  const open = { Language: "Hinglish speech (from the page's settings); caption language not confirmed.",
    Pronunciation: 'not confirmed. Names and numbers B1 spotted in the script: Example Lab; 40. Check the script for others.',
    Logo: 'missing. B1 has no logo file for @examplepage; ask for the real file for the end card.',
    Permission: 'not confirmed. Get a yes from @exampleschool before using their video.',
    Music: 'Missing. B1 has no music file for this reel; needed only if the reel has music.' };
  const b = A.parseAvatarBrief(lines(open));
  assert.deepEqual(b.ask, ['caption language', 'logo file for the end card', 'permission to reuse the source clip', 'how to say the names and numbers']);
  assert.equal(b.language, "Hinglish speech (from the page's settings)", 'the confirmed speech language is kept');
  for (const k of ['pronunciation', 'logo', 'permission']) assert.equal(b[k], '', k);
  assert.match(b.not_given.pronunciation, /Example Lab; 40/, "B1's note is kept for the person");

  const none = A.parseAvatarBrief(lines({ ...open, Language: 'not confirmed.' }));
  assert.equal(none.language, ''); assert.equal(none.ask[0], 'spoken language');
  const both = A.parseAvatarBrief(lines({ ...open, Language: 'not confirmed; caption language not confirmed.' }));
  assert.deepEqual(both.ask.slice(0, 2), ['spoken language', 'caption language']);

  const given = A.parseAvatarBrief(lines({ Language: 'Hinglish speech, English captions.', Pronunciation: '40 is chaalis', Logo: 'logo.png, the missing tagline is fine',
    Permission: 'confirmed by the owner', Music: 'bed.mp3' }));
  assert.deepEqual(given.ask, []); assert.deepEqual(given.not_given, {});
  assert.equal(given.language, 'Hinglish speech, English captions.'); assert.equal(given.logo, 'logo.png, the missing tagline is fine');

  const old = A.parseAvatarBrief(BRIEF);
  assert.deepEqual(old.ask, ['spoken language', 'permission to reuse the source clip'], 'an older brief without these lines is unchanged');
  assert.deepEqual(old.not_given, {});
});
