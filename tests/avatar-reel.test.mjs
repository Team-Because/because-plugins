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
  writeFileSync(join(S, 'clients', 'p', 'avatar.json'), JSON.stringify({ instagram: 'p', heygen: { avatar_id: 'a1', voice_id: 'v1' } }));
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v' }));
  const sb = { client: 'p', avatar: { id: 'a1' }, voice: { id: 'v1' }, beats: [{ says: 'Hello there.' }], script: { seconds: 1 } };
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify(sb));
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  let r = cli('script', 'clients/p/videos/v');
  assert.equal(r.status, 3); assert.match(r.stderr, /Not approved/);
  assert.equal(cli('approve', 'clients/p/videos/v').status, 0);
  r = cli('script', 'clients/p/videos/v');
  assert.equal(r.status, 0, r.stderr); assert.equal(JSON.parse(r.stdout).script, 'Hello there.');
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify({ ...sb, beats: [{ says: 'Changed.' }] }));
  assert.equal(cli('script', 'clients/p/videos/v').status, 3);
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
