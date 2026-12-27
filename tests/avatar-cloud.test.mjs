// An avatar reel in one Claude cloud session: the brief comes from B1's connector, a person says yes twice (script and
// storyboard, then the price of one voice and one render), the word times come with the voice, and laptop setup stays out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const PLUGIN = join(import.meta.dirname, '..', 'plugins', 'because-video-studio'), TOOLS = join(PLUGIN, 'tools');
const A = await import(pathToFileURL(join(TOOLS, 'avatar-brief.mjs')).href);
const py = process.platform === 'win32' ? 'python' : 'python3';

const block = (beats) => `Make an avatar-led reel for @sample.page (Sample Page).

Source post (our B-roll, credit it): https://www.instagram.com/reel/SRC1/ (@sample.school)
Logo: not needed for this video. The editor adds it in the final edit.

Caption: A new lab. Video: @sample.school

\`\`\`b1-avatar-brief v1
${JSON.stringify({ page: 'sample.page', source: { url: 'https://www.instagram.com/reel/SRC1/', owner: 'sample.school', kind: 'video', duration_sec: 14 }, beats })}
\`\`\``;
const BEATS = [
  { t: [0, 3], avatar_says: 'Seen this lab?', broll: { use: 'avatar-only', at: null, note: '' }, on_screen: '', presenter_size: 'full' },
  { t: [3, 9], avatar_says: 'This is the lab.', broll: { use: 'source-clip', at: '3-5s, 8-10.5s', note: 'benches' }, on_screen: 'Lab', presenter_size: 'lower-half', captions: ['This is', 'the lab'] },
];

test("B1's page_brief answer is read like a pasted brief, with several clips, presenter size and captions", () => {
  const b = A.parseAvatarBrief(JSON.stringify({ page: { handle: 'sample.page' }, version: 'v1', stillNeeded: [], brief: block(BEATS) }));
  assert.equal(b.page, 'sample.page');
  assert.deepEqual(b.beats[1].ranges, [[3, 5], [8, 10.5]]);
  assert.deepEqual(b.beats[1].captions, ['This is', 'the lab']);
  assert.equal(b.beats[1].presenter_size, 'lower-half');
  assert.equal(b.layout, 'split'); assert.equal(b.blank_end, true, 'the editor adds the logo: an empty end card');
  assert.ok(A.parseAvatarBrief(block([BEATS[0], { ...BEATS[1], broll: { use: 'source-clip', at: '3-5s, 12-16s' } }])).problems.some((p) => /clip 12-16 s runs past/.test(p)), 'every range is checked');
  assert.equal(A.parseAvatarBrief(block(BEATS)).beats.length, 2);
});

test('two stops: storyboard first, then one price for the voice and the render; a much longer voice or a new line needs a new yes', () => {
  const S = mkdtempSync(join(tmpdir(), 'ac-')), V = 'clients/p/videos/v', vd = join(S, V);
  cpSync(TOOLS, join(S, 'tools'), { recursive: true });
  for (const d of ['docs', 'heygen']) mkdirSync(join(vd, d), { recursive: true });
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v' }));
  const sbFile = join(vd, 'docs', 'storyboard.json'), save = (o) => writeFileSync(sbFile, JSON.stringify(o));
  const sb = { client: 'p', slug: 'v', avatar: { id: 'look-1' }, voice: { id: 'voice-1', provider: 'elevenlabs' }, beats: [{ says: 'Hello there.' }], notes: [], script: { seconds: 10, words: 2, text: 'Hello there.' } };
  const withVoice = (seconds, says = 'Hello there.') => { writeFileSync(join(vd, 'heygen', 'voice.mp3'), 'take');
    save({ ...sb, beats: [{ says }], notes: ['x'], script: { ...sb.script, seconds, text: says }, voice: { ...sb.voice, audio: { file: `${V}/heygen/voice.mp3`, sha: createHash('sha256').update('take').digest('hex').slice(0, 16), seconds } } }); };
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  save(sb);
  assert.match(cli('approve', V, '--price', '10 credits').stderr, /the finished voice file/, 'no price before the storyboard has its own yes');
  let r = cli('approve', V, '--plan');
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /nothing is paid yet/);
  assert.equal(cli('script', V).status, 3, 'a yes to the storyboard alone never renders');
  assert.match(cli('approve', V).stderr, /name the HeyGen price/);
  r = cli('approve', V, '--price', '10 credits and 300 characters');
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /one voice and one render/);
  assert.equal(cli('script', V).status, 3, 'no render without the voice');
  withVoice(11);
  r = cli('script', V);
  assert.equal(r.status, 0, r.stderr); assert.equal(JSON.parse(r.stdout).avatar_id, 'look-1');
  withVoice(12); assert.equal(cli('script', V).status, 3, 'over 15% longer costs more than was agreed');
  withVoice(10, 'Hello you.'); assert.equal(cli('script', V).status, 3, 'another line is another storyboard');
});

test('word times come from the ElevenLabs answer, without delivery tags', () => {
  const words = [{ text: '[warm]', start: 0, end: 0.1 }, { text: 'नमस्ते', start: 0.1, end: 0.5 }, { text: ' ', start: 0.5, end: 0.6, type: 'spacing' }, { text: 'lab', start: 0.6, end: 0.9 }];
  assert.deepEqual(A.wordTimes({ sessions: [{ media: [{ url: 'x', words }] }] }), [{ w: 'नमस्ते', start: 0.1, end: 0.5 }, { w: 'lab', start: 0.6, end: 0.9 }]);
  assert.equal(A.wordTimes({ status: 'done', media: [{ url: 'x' }] }), null);
});

test('the editor adds the logo: the split-screen reel ends on an empty card, and only then', () => {
  const code = `import json, sys
sys.path.insert(0, sys.argv[1]); import avatar_split as S
b = [{'n': 1, 'layout': 'avatar-only', 'captions': ['Hi']}, {'n': 2, 'layout': 'source-clip', 'clips': [[4, 6]], 'captions': ['Lab']}]
w = [[{'w': 'Hi', 'start': 0.1, 'end': 1}], [{'w': 'Lab', 'start': 3.1, 'end': 4}]]
print(json.dumps([S.plan(b, [(0, 3), (3, 5)], w, 5, x) for x in (False, True)]))`;
  const r = spawnSync(py, ['-c', code, TOOLS], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [without, blank] = JSON.parse(r.stdout);
  assert.ok(without.segs.every((s) => s[2] !== 'card'));
  assert.deepEqual(blank.segs.at(-1), [5, 6.8, 'card', 0]); assert.equal(blank.end, 6.8);
});

test('the session note keeps avatar reels in the cloud and sends setup to the computer; cloud setup never runs on a computer', () => {
  const run = (f, env) => spawnSync(process.execPath, [join(PLUGIN, 'scripts', f)], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE: '', ...env } });
  const note = run('session-check.mjs', { CLAUDE_CODE_REMOTE: 'true' }).stdout;
  assert.match(note, /avatar-reel skill/); assert.match(note, /choose Local/);
  const r = run('cloud-setup.mjs', {});
  assert.equal(r.status, 1); assert.match(r.stdout, /not a Claude cloud session/);
  assert.match(readFileSync(join(PLUGIN, 'skills', 'avatar-reel', 'SKILL.md'), 'utf8'), /references\/cloud\.md/);
});

test('presenter size: every clip full screen is the full layout; a clip without the presenter fills the screen inside split', () => {
  const clip = (o) => ({ ...BEATS[1], ...o });
  assert.equal(A.parseAvatarBrief(block([BEATS[0], clip({ presenter_size: 'hidden' })])).layout, 'full');
  assert.equal(A.parseAvatarBrief(block([BEATS[0], clip({ presenter_size: undefined })])).layout, undefined, 'an older brief keeps the page setting');
  assert.ok(A.parseAvatarBrief(block([BEATS[0], clip({ presenter_size: 'full' })])).problems.some((p) => /full screen but also gives their clip/.test(p)));
  const code = `import json, sys
sys.path.insert(0, sys.argv[1]); import avatar_split as S
b = [{'n': 1, 'layout': 'source-clip', 'clips': [[0, 3]], 'captions': ['One']}, {'n': 2, 'layout': 'source-clip', 'wide': True, 'clips': [[4, 7]], 'captions': ['Two']}, {'n': 3, 'layout': 'source-clip', 'clips': [[8, 11]], 'captions': ['Three']}, {'n': 4, 'layout': 'avatar-only', 'captions': ['Four']}]
sp = [(0, 3), (3, 6), (6, 9), (9, 12)]
w = [[{'w': x, 'start': a + 0.1, 'end': z - 0.2}] for x, (a, z) in zip(['One', 'Two', 'Three', 'Four'], sp)]
p = S.plan(b, sp, w, 12); print(json.dumps({'p': p, 'm': S.slides(p['segs']), 'c': S.captions(b, sp, w, p)}))`;
  const r = spawnSync(py, ['-c', code, TOOLS], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.p.segs.map((s) => s[2]), ['split', 'wide', 'split', 'full']);
  assert.deepEqual([o.p.shots.map((s) => s.beat), o.p.wide.map((s) => s.beat)], [[1, 3], [2]]);
  assert.deepEqual(o.m, [[-0.4, 1], [3, -1], [5.55, 1], [9, -1]], 'the presenter moves back under the full-screen clip');
  assert.deepEqual(o.c.map((c) => c[2]), ['One', 'Two', 'Three', 'Four']);
});

test('a photo post is not a clip with bad times, and is credited as a photo', () => {
  const b = A.parseAvatarBrief(block([BEATS[0], { ...BEATS[1], broll: { use: 'source-clip', at: null, note: 'the poster' } }]).replace('"kind":"video","duration_sec":14', '"kind":"image","duration_sec":null'));
  assert.equal(b.source.kind, 'image'); assert.equal(b.caption_only, false);
  assert.ok(!b.problems.some((p) => /beat 2/.test(p)), b.problems.join('\n'));
  assert.equal(A.captionWithCredit('Hi', 'sample.school', 'image'), 'Hi\n\nPhoto: @sample.school');
});

test('B1 and HeyGen alone: a chosen HeyGen voice makes the finished file; without it the page says exactly what is missing', () => {
  const S = mkdtempSync(join(tmpdir(), 'ah-')), V = 'clients/p/videos/v', vd = join(S, V);
  cpSync(TOOLS, join(S, 'tools'), { recursive: true }); mkdirSync(join(vd, 'docs'), { recursive: true });
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v', presenter: { heygen_look_id: 'look-1', elevenlabs_voice_id: null }, source: {}, beats: [{ t: [0, 3], avatar_says: 'Hello there.', use: 'avatar-only', on_screen: '' }] }));
  writeFileSync(join(vd, 'docs', 'clips.json'), JSON.stringify([{ beat: 1, use: 'avatar-only', status: 'no clip' }]));
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  let r = cli('storyboard', V, '--no-open');
  assert.match(r.stderr, /ElevenLabs voice ID/); assert.match(r.stderr, /voice_route=heygen-file voice_id=/);
  cli('settings', 'p', 'voice_route=heygen-file');
  assert.match(cli('storyboard', V, '--no-open').stderr, /HeyGen voice_id/);
  cli('settings', 'p', 'voice_id=hv-1', 'voice_name=Asha');
  const o = JSON.parse(cli('voice', V).stdout);
  assert.equal(o.heygen_voice_id, 'hv-1'); assert.equal(o.elevenlabs_voice_id, undefined); assert.match(o.note, /create_speech/);
  assert.doesNotMatch(cli('storyboard', V, '--no-open').stderr, /are not set/, 'the voice is settled');
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify({ client: 'p', slug: 'v', avatar: { id: 'look-1' }, voice: { id: 'hv-1', provider: 'heygen-file' }, beats: [{ says: 'Hello there.' }], script: { seconds: 1, text: 'Hello there.' } }));
  assert.match(cli('approve', V, '--price', 'x').stderr, /the finished voice file/, 'it is a finished file like any other');
});
