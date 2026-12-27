// Music for avatar reels (tools/avatar-music.mjs): picked without asking, in the agreed order, with every fallback. Codex is
// replaced by a stand-in, so nothing here uses a ChatGPT plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const TOOLS = join(import.meta.dirname, '..', 'plugins', 'because-video-studio', 'tools');
const { saysNoMusic, parseAvatarBrief } = await import(pathToFileURL(join(TOOLS, 'avatar-brief.mjs')).href);
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const need = { skip: !ffmpeg && 'no ffmpeg on this machine' };
const tone = (f, s) => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=330:duration=${s}`, f]);
const CUES = { end: 6.24, hook_end: 2, card_at: 5 };
const SB = { client: 'p', page: 'examplepage', layout: 'split', angle: 'children learn by repairing', beats: [{ says: 'The children at Secretname School fixed forty toys.' }] };

// A studio folder of its own, with a Codex that acts out one behaviour and writes down every call.
async function studio(behaviour, login = 'Logged in using ChatGPT') {
  const S = mkdtempSync(join(tmpdir(), 'am-')), vd = join(S, 'clients', 'p', 'videos', 'v');
  cpSync(TOOLS, join(S, 'tools'), { recursive: true }); mkdirSync(vd, { recursive: true });
  tone(join(S, 'made.wav'), 6.3);
  writeFileSync(join(S, 'codex.cjs'), `const fs = require('fs'), a = process.argv.slice(2);
if (a[0] === 'login') { console.log(${JSON.stringify(login)}); process.exit(0); }
const prompt = fs.readFileSync(0, 'utf8'), resume = a[1] === 'resume', name = prompt.match(/as (track-\\d+)\\.wav/)[1];
fs.appendFileSync(${JSON.stringify(join(S, 'calls.jsonl'))}, JSON.stringify({ a, prompt, resume }) + '\\n');
const say = (o) => console.log(JSON.stringify(o)), reply = (status, file = '') => fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ status, file }));
const make = (f = name + '.wav') => fs.copyFileSync(${JSON.stringify(join(S, 'made.wav'))}, f);
say({ type: 'thread.started', thread_id: 'sess-1' });
say({ type: 'item.completed', item: { type: 'command_execution', aggregated_output: 'manual: moderation_blocked, usage limit, rate limited, not logged in' } });
${behaviour}`);
  process.env.CODEX = join(S, 'codex.cjs');
  const M = await import(pathToFileURL(join(S, 'tools', 'avatar-music.mjs')).href);
  const calls = () => (existsSync(join(S, 'calls.jsonl')) ? readFileSync(join(S, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const local = (dir) => { copyFileSync(join(S, 'made.wav'), join(dir, 'local.wav')); return { file: join(dir, 'local.wav'), seconds: 6.3, engine: 'the test engine' }; };
  const pick = (o = {}) => M.pickMusic(vd, SB, CUES, { say: () => {}, local, ...o });
  return { S, vd, M, calls, pick, note: () => readFileSync(join(vd, 'out', 'music.txt'), 'utf8') };
}

test('the brief: only a clear "no music" turns music off, and music is never a question', () => {
  for (const v of ['No music.', 'no background music', 'No music for this reel.', 'Without music', "Don't add music", 'No music please', 'voice only'])
    assert.equal(saysNoMusic(v), true, v);
  for (const v of ['', 'missing. B1 has no music file for this reel; needed only if the reel has music.', 'not needed for the presenter. The editor adds it', 'none', 'not confirmed',
    'no music file yet', 'No music chosen, the studio picks it', 'No music yet', 'No music; the editor adds it', 'automatic: the Video Studio chooses it', 'soft piano'])
    assert.equal(saysNoMusic(v), false, v);
  const brief = (m) => parseAvatarBrief(`Make an avatar-led reel for @p.\n${m}\nCaption: c\n\n\`\`\`b1-avatar-brief v1\n{"beats":[{"t":[0,3],"avatar_says":"Hi"}]}\n\`\`\``);
  for (const m of ['', 'Music: missing. B1 has no music file.', 'Music: No music.']) assert.ok(!brief(m).ask.some((x) => /music/i.test(x)), m);
  assert.equal(brief('Music: No music.').no_music, true); assert.equal(brief('').no_music, false);
});

test('the request: exact length, light hook, clean ending, instrumental, and nothing from the brief word for word', async () => {
  const { M } = await studio('');
  const b = M.musicBrief(SB), r = M.soundRequest(b, CUES);
  assert.equal(b.kind, 'school');
  assert.match(r, /exactly 6\.3 seconds/); assert.match(r, /0 to 2 s: a light, sparse opening/); assert.match(r, /one warm final chord starts at 5 s, clearly heard under a logo card/);
  assert.match(r, /Instrumental only: no singing/); assert.match(r, /100 BPM/); assert.match(r, /Leave room for speech/);
  assert.doesNotMatch(r, /Secretname|examplepage|forty/);
  assert.equal(M.musicBrief({ ...SB, angle: 'a school bus accident' }).kind, 'serious', 'sad news is never cheerful');
  assert.equal(M.musicBrief({ beats: [{ says: 'नया फ्लैट' }] }).kind, 'property'); assert.equal(M.musicBrief({ beats: [] }).kind, 'news');
  for (const bad of ['in the style of a famous band', 'sounds like that song', 'with vocals', 'like @someone']) assert.throws(() => M.safeWords(bad), /no artist/, bad);
  assert.equal(M.safeWords('calm and  hopeful'), 'calm and hopeful');
});

test('Codex Sound makes the track once; the next cut reuses it; the source and request sit beside the reel', need, async () => {
  const s = await studio(`make('music-6.3s-abc.wav'); reply('saved', 'music-6.3s-abc.wav');`);
  const t = await s.pick();
  assert.equal(t.source, 'codex'); assert.ok(existsSync(join(s.S, t.file)));
  const [c] = s.calls();
  assert.equal(c.a.at(-1), '-', 'the request goes in on stdin'); assert.ok(c.a.includes('workspace-write'));
  assert.match(c.prompt, /Submit it exactly once/); assert.match(c.prompt, /do not retry it or reword it/);
  await s.pick(); assert.equal(s.calls().length, 1, 'a second cut uses the same track');
  assert.match(s.note(), /OpenAI Sound through Codex/); assert.match(s.note(), /SynthID/); assert.match(s.note(), /exactly 6\.3 seconds/);
  assert.doesNotMatch(s.note(), /sess-1/, 'the session stays private');
  await s.pick({ fresh: true }); assert.equal(s.calls().length, 2, 'a person can ask for another one');
});

test('a track that was made but not saved is fetched from the same session, never made again', need, async () => {
  const s = await studio(`if (resume) { make(); reply('saved', name + '.wav'); } else reply('unsaved');`);
  assert.equal((await s.pick()).source, 'codex');
  const [a, b] = s.calls();
  assert.equal(a.resume, false); assert.equal(b.resume, true); assert.equal(b.a[2], 'sess-1');
  assert.match(b.prompt, /get_audio_result/); assert.match(b.prompt, /Never call generate_audio/);
  const lost = await studio(`reply('unsaved');`), t = await lost.pick();
  assert.equal(t.source, 'local'); assert.match(t.why[0], /could not be saved/);
  await lost.pick({ fresh: true });
  assert.deepEqual(lost.calls().map((c) => c.resume), [false, true, true], 'asked again: still only fetched');
});

test('blocked is final: no retry, no rewording, the studio engine instead', need, async () => {
  const s = await studio(`reply('blocked');`);
  const t = await s.pick();
  assert.equal(t.source, 'local'); assert.match(t.why[0], /safety check blocked/); assert.equal(s.calls().length, 1);
  s.M.setBrief(s.vd, { mood: 'something else' });
  await s.pick({ fresh: true }); assert.equal(s.calls().length, 1, 'not sent again, not even in other words');
});

test('no Codex, signed out, an API key, no Sound, over the limit: the studio engine, and with no engine no music, said plainly', need, async () => {
  const cases = [['', 'Not logged in', /not signed in/], ['', 'Logged in using an API key - sk-x', /not signed in with ChatGPT/], [`reply('unavailable');`, undefined, /paid ChatGPT plan, Go or above/],
    [`say({ type: 'turn.failed', error: { message: 'You have hit your usage limit' } }); process.exit(1);`, undefined, /usage limit/], [`process.exit(1);`, undefined, /could not make the track/]];
  for (const [behaviour, login, why] of cases) {
    const s = await studio(behaviour, login), t = await s.pick();
    assert.equal(t.source, 'local', String(why)); assert.match(t.why[0], why); assert.ok(s.calls().length <= 1);
  }
  const s = await studio(''); process.env.CODEX = join(s.S, 'no-such-codex');
  const t = await s.pick({ local: () => null });
  assert.equal(t.source, 'none'); assert.match(t.why.join(' '), /not installed.*did not run/s); assert.match(s.note(), /the reel has no music/);
});

test('a supplied file wins, "none" is respected, a licensed library track comes before Codex, an unlicensed one is never used', need, async () => {
  const s = await studio(`make(); reply('saved');`), lib = join(s.S, 'clients', 'p', 'music'); mkdirSync(lib, { recursive: true });
  copyFileSync(join(s.S, 'made.wav'), join(lib, 'calm.wav')); tone(join(lib, 'short.wav'), 2);
  const list = (rows) => writeFileSync(join(lib, 'tracks.json'), JSON.stringify(rows));
  list([{ file: 'calm.wav', for: ['school'] }, { file: 'short.wav', licence: 'ok', for: ['school'] }, { file: '../../../made.wav', licence: 'ok', for: ['school'] }, { file: 'calm.wav', licence: 'ok', for: ['property'] }]);
  assert.equal((await s.pick()).source, 'codex', 'no licence, too short, outside the folder, another kind of page');
  rmSync(join(s.vd, 'music'), { recursive: true });
  list([{ file: 'calm.wav', licence: 'Example library, invoice 1', for: ['school'] }]);
  assert.equal((await s.pick()).source, 'library'); assert.match(s.note(), /Licence: Example library, invoice 1/);
  s.M.supplyMusic(s.vd, join(s.S, 'made.wav'));
  assert.equal((await s.pick({ off: true })).source, 'supplied', 'a person\'s file also wins over the brief');
  s.M.setMode(s.vd, 'none'); assert.equal((await s.pick()).source, 'none');
  assert.equal(s.calls().length, 1);
  const off = await studio(`make(); reply('saved');`);
  assert.equal((await off.pick({ off: true })).source, 'none'); assert.equal(off.calls().length, 0);
  assert.throws(() => off.M.supplyMusic(off.vd, join(off.S, 'codex.cjs')), /audio file/);
});

test('the mix: 20 dB under the voice, lower when the music would crowd quiet words, and inside the loudness range', need, () => {
  const d = mkdtempSync(join(tmpdir(), 'mix-')), f = (n) => join(d, n);
  const make = (n, e) => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc='${e}':d=8:s=48000`, f(n)]);
  make('steady.wav', '0.3*sin(2*PI*700*t)'); make('uneven.wav', '0.3*sin(2*PI*700*t)*(0.25+0.75*lt(t,4))'); make('music.wav', '0.2*sin(2*PI*440*t)');
  const code = 'import sys,json\nsys.path.insert(0,sys.argv[1]); import avatar_split as S\nd=sys.argv[2]\nprint(json.dumps([[S.mix(d+"/"+v+".wav",m and d+"/music.wav",9.5,d+"/out.wav"),S.lufs(d+"/out.wav")] for v,m in (("steady",1),("uneven",1),("steady",None))]))';
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (spawnSync(py, ['-c', 'import numpy']).status !== 0) return;
  const r = spawnSync(py, ['-c', code, TOOLS, d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [steady, uneven, none] = JSON.parse(r.stdout);
  assert.equal(steady[0].under_db, 20); assert.ok(steady[0].clear_db >= 12, r.stdout);
  assert.ok(uneven[0].under_db > 20 && uneven[0].clear_db >= 11.9, `music goes lower under quiet words: ${r.stdout}`);
  assert.deepEqual(none[0], {});
  for (const [, l] of [steady, uneven, none]) assert.ok(l <= -13.6 && l >= -15, `${l} LUFS`);
});

test('B1\'s "automatic" line runs the music steps with its mood hint; the approved script wins', need, async () => {
  const b = parseAvatarBrief(readFileSync(join(import.meta.dirname, 'fixtures', 'avatar-brief-automatic-music.txt'), 'utf8'));
  assert.match(b.music, /^automatic/); assert.equal(b.no_music, false, 'its last words, "deliver without music", do not switch it off');
  assert.equal(b.music_mood, 'cheerful and lively'); assert.deepEqual(b.ask, ['permission to reuse the source clip', 'how to say the names and numbers']);
  const s = await studio(`make(); reply('saved');`), sb = { ...SB, angle: b.angle, beats: b.beats.map((x) => ({ says: x.avatar_says })) };
  assert.equal(s.M.musicBrief(sb, {}, b.music_mood).mood, 'cheerful and lively'); assert.equal(s.M.musicBrief(sb, {}, b.music_mood).tempo, 112);
  assert.equal(s.M.musicBrief(sb, { mood: 'tender', tempo: 80 }, b.music_mood).mood, 'tender', 'set from the approved script');
  assert.match(s.M.musicBrief({ ...sb, angle: 'an accident at the event' }, {}, b.music_mood).mood, /^serious/);
  assert.match(s.M.musicBrief(sb, {}, 'in the style of a famous band').mood, /^warm, hopeful/, 'anything but mood words is ignored');
  assert.equal(s.M.musicBrief({ beats: [{ says: 'Diwali ki taiyari' }] }).kind, 'festive');
  assert.equal((await s.pick({ off: b.no_music, hint: b.music_mood })).source, 'codex');
  assert.match(s.calls()[0].prompt, /Mood: cheerful and lively\./); assert.doesNotMatch(s.calls()[0].prompt, /automatic|Sample Preschool|sample\.page/);
});

test('a track that dies away early is heard to the end of the reel, with a clean join and a short fade', need, () => {
  const py = process.platform === 'win32' ? 'python' : 'python3', d = mkdtempSync(join(tmpdir(), 'fit-'));
  if (spawnSync(py, ['-c', 'import numpy']).status !== 0) return;
  const code = `import sys, json, subprocess, numpy as np
sys.path.insert(0, sys.argv[1]); import avatar_split as S
d = sys.argv[2]; r = 48000; t = np.arange(22 * r) / r
def wav(name, x): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', '-', d + '/' + name], input=x.astype(np.float32).tobytes(), check=True)
beat = np.exp(-(t % 0.6) * 4); note = np.array([220, 277, 330, 440])[(t // 0.6).astype(int) % 4]
tune = 0.3 * beat * np.sin(2 * np.pi * note * (t % 0.6)); full = tune * (t < 21.9); early = tune * np.clip((18 - t) / 1.5, 0, 1)
wav('full.wav', full); wav('early.wav', early); wav('voice.wav', 0.3 * np.sin(2 * np.pi * 700 * t) * (t < 20)); wav('tiny.wav', tune[:3 * r])
out = {}
for n in ('full', 'early'):
    f, i = S.fit_music(d + '/' + n + '.wav', 22, d + '/fit.wav'); x = S.pcm(f)
    out[n] = [i, S.last_heard(x), len(x) / r, float(np.abs(np.diff(x[:, 0])).max() / np.abs(np.diff(S.pcm(d + '/' + n + '.wav')[:, 0])).max())]
i = S.mix(d + '/voice.wav', d + '/early.wav', 22, d + '/mix.wav'); m = S.pcm(d + '/mix.wav')[:, 0]
db = lambda a, z: float(10 * np.log10((m[int(a * r):int(z * r)] ** 2).mean() + 1e-12))
out['mix'] = [i, db(20.2, 21.2), db(21.95, 22), S.lufs(d + '/mix.wav')]
out['tiny'] = S.mix(d + '/voice.wav', d + '/tiny.wav', 22, d + '/mix.wav')
print(json.dumps(out))`;
  const r = spawnSync(py, ['-c', code, TOOLS, d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.deepEqual(o.full[0], {}, 'a track that lasts is left alone');
  const [p, q] = o.early[0].music_repeats_s;
  assert.ok(Math.abs((q - p) / 2.4 - Math.round((q - p) / 2.4)) < 0.02, `joined a whole number of bars apart: ${q - p}`);
  assert.ok(o.early[1] >= 21.5 && Math.abs(o.early[2] - 22) < 0.01, JSON.stringify(o.early)); assert.ok(o.early[3] < 1.3, 'no click at the join');
  assert.ok(o.mix[1] > -45, `music under the end card: ${o.mix[1]} dB`); assert.ok(o.mix[2] < o.mix[1] - 15, 'faded at the very end');
  assert.ok(o.mix[3] <= -13.6 && o.mix[3] >= -15); assert.equal(o.tiny.music_ends_at, undefined, 'a very short file still repeats');
});
