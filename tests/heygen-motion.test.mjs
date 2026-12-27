// HeyGen motion prompts (skills/heygen-motion): only the presenter moves, the checker catches what went wrong in real
// renders, every example passes it, and the avatar reel refuses a storyboard without a passing prompt for the look.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const PLUGIN = join(import.meta.dirname, '..', 'plugins', 'because-video-studio');
const M = await import(pathToFileURL(join(PLUGIN, 'tools', 'heygen-motion.mjs')).href);
const EXAMPLES = readFileSync(join(PLUGIN, 'skills', 'heygen-motion', 'references', 'examples.md'), 'utf8');

const GOOD = `**Prompt:** A woman stands at an empty bus stop in soft evening light, talking cheerfully to the camera. Her right hand holds a small furry mic just below her chin and keeps it there. Early on, on the question, her brows lift and her left hand opens into a small open-palm gesture at waist height, then relaxes at her side. Midway she nods twice and looks away for a moment while she thinks, then back to the lens. Near the end she breaks into a real smile, opens the free hand once and lets it rest. Her head stays upright, with a slight tilt of a few degrees that returns to centre. The background stays completely still, the billboard stays still and sharp, the shelter stays empty and nobody appears. Camera locked on a tripod: no zoom, no cuts, no sway.

**Avoid:** people appearing, warped billboard text, stiff or looping gestures, warped fingers, mic leaving her chin.`;
const check = (text) => M.motionCheck(M.parseMotion(text));

test('every example passes the checker with no errors', () => {
  const parts = EXAMPLES.split(/^## /m).slice(1).filter((p) => /\*\*Prompt:\*\*/.test(p));
  assert.equal(parts.length, 4);
  for (const p of parts) {
    const r = check(p);
    assert.equal(r.ok, true, `${p.split('\n')[0]}: ${r.errors.join('; ')}`);
    assert.ok(r.words >= 100 && r.words <= 180, `${p.split('\n')[0]}: ${r.words} words`);
  }
  assert.deepEqual(check(GOOD), { ok: true, errors: [], warnings: [], words: check(GOOD).words });
});

test('rule 1: people moving in the background are an error, also the ones already in the photo', () => {
  for (const bad of ['A few people walk past behind her.', 'The students already there chat and move in place.'])
    assert.match(check(GOOD.replace('The background stays', `${bad} The background stays`)).errors.join('\n'), /rule 1/, bad);
});

test('rule 2: the background never moves and the camera is locked, which replaces the older "motion on both sides"', () => {
  for (const bad of ['On both sides, the leaves sway softly in the breeze.', 'Soft daylight shifts across the wall.', 'A few dry leaves drift across the pavement.', 'The curtain stirs.'])
    assert.match(check(GOOD.replace('The background stays', `${bad} The background stays`)).errors.join('\n'), /rule 2: the background is asked to move/, bad);
  assert.match(check(GOOD.replace('Camera locked on a tripod: no zoom, no cuts, no sway.', 'Handheld phone camera with slight sway. No zoom, no cuts.')).errors.join('\n'), /swaying camera/);
  assert.match(check(GOOD.replace('The background stays completely still, the billboard stays still and sharp, ', '')).errors.join('\n'), /background stays completely still/);
  const plant = check(GOOD.replace('The background stays', 'The plants and the light stay still while her hand moves. The background stays'));
  assert.equal(plant.ok, true, plant.errors.join('; '));
});

test('the other rules: unlocked text, too long, no rest, ignored actions, a swinging head, an empty space, no Avoid line', () => {
  assert.match(check(GOOD.replace('the billboard stays still and sharp, ', 'the billboard is behind her, ')).errors.join('\n'), /rule 3/);
  assert.match(check(GOOD.replace('Midway she', 'and she keeps talking about the cafe and the menu and the coffee '.repeat(14) + 'Midway she')).errors.join('\n'), /rule 4/);
  assert.match(check(GOOD.replace(', then relaxes at her side', '').replace(' and lets it rest', '')).warnings.join('\n'), /rule 5: end the gesture/);
  assert.match(check(GOOD.replace('Midway she', 'She leans forward. Midway she')).warnings.join('\n'), /leg change, a knee tap and a lean/);
  assert.match(check(GOOD.replace('the shelter stays empty and nobody appears', 'the shelter is behind her')).warnings.join('\n'), /rule 6: the shelter/);
  assert.match(check(GOOD.split('**Avoid:**')[0]).errors.join('\n'), /no Avoid line/);
});

test('one text box: the Avoid line is read from its own line, from inside the prompt, or from an older Negative line', () => {
  const m = M.parseMotion(GOOD), box = M.withAvoid(m);
  assert.match(box, /no sway\. Avoid: people appearing, .*her chin\.$/);
  assert.deepEqual(M.parseMotion(`**Prompt:** ${box}`), m);
  assert.deepEqual(M.parseMotion(GOOD.replace('**Avoid:**', '**Negative:**')), m);
});

test('the avatar reel refuses a storyboard without a passing motion prompt, and hands the prompt to HeyGen after approval', () => {
  const S = mkdtempSync(join(tmpdir(), 'hm-')), vd = join(S, 'clients', 'p', 'videos', 'v');
  cpSync(join(PLUGIN, 'tools'), join(S, 'tools'), { recursive: true });
  mkdirSync(join(vd, 'docs'), { recursive: true });
  writeFileSync(join(S, 'clients', 'p', 'avatar.json'), JSON.stringify({ instagram: 'p', heygen: { avatar_id: 'look-1', voice_id: 'v1', voice_route: 'heygen' } }));
  writeFileSync(join(vd, 'docs', 'avatar-brief.json'), JSON.stringify({ client: 'p', slug: 'v', page: 'p', source: { owner: 'o' }, caption: 'c',
    beats: [{ t: [0, 3], avatar_says: 'Hello there.', use: 'avatar-only', on_screen: '' }] }));
  writeFileSync(join(vd, 'docs', 'clips.json'), JSON.stringify([{ beat: 1, use: 'avatar-only', status: 'no clip' }]));
  const cli = (...a) => spawnSync(process.execPath, [join(S, 'tools', 'avatar-reel.mjs'), ...a], { cwd: S, encoding: 'utf8' });
  let r = cli('storyboard', 'clients/p/videos/v', '--no-open');
  assert.equal(r.status, 1); assert.match(r.stderr, /no motion prompt for this look/);
  writeFileSync(join(S, 'bad.md'), GOOD.replace('The background stays', 'People walk past behind her. The background stays'));
  r = cli('motion', 'clients/p/videos/v', 'bad.md');
  assert.equal(r.status, 1); assert.match(r.stdout, /rule 1/);
  assert.equal(existsSync(join(S, 'clients', 'p', 'avatar', 'motion', 'look-1.md')), false, 'a failing prompt is not saved');
  writeFileSync(join(S, 'good.md'), GOOD); writeFileSync(join(S, 'look.jpg'), 'x');
  r = cli('motion', 'clients/p/videos/v', 'good.md', '--photo', 'look.jpg');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(S, 'clients', 'p', 'avatar', 'looks', 'look-1.jpg')));
  const sb = { client: 'p', avatar: { id: 'look-1' }, voice: { id: 'v1' }, beats: [{ says: 'Hello there.' }], script: { seconds: 1 },
    motion: M.parseMotion(GOOD) };
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify(sb));
  r = cli('approve', 'clients/p/videos/v', '--price', 'test');
  assert.equal(r.status, 1); assert.match(r.stderr, /the presenter photo/);
  sb.photo = { file: 'clients/p/avatar/looks/look-1.jpg', sha: createHash('sha256').update('x').digest('hex').slice(0, 16) };
  writeFileSync(join(vd, 'docs', 'storyboard.json'), JSON.stringify(sb));
  assert.equal(cli('approve', 'clients/p/videos/v', '--price', 'test').status, 0);
  const inputs = JSON.parse(cli('script', 'clients/p/videos/v').stdout);
  assert.match(inputs.motion_prompt, /^A woman stands at an empty bus stop/);
  assert.match(inputs.motion_prompt, /Avoid: people appearing/);
  assert.equal(inputs.motion_negative, undefined, 'HeyGen has no negative field');
  writeFileSync(join(S, 'clients', 'p', 'avatar', 'looks', 'look-1.jpg'), 'another photo');
  assert.equal(cli('script', 'clients/p/videos/v').status, 3, 'a swapped photo needs a new yes');
});

test('the storyboard page shows the look photo and how the presenter moves', async () => {
  const { avatarStoryboardHtml } = await import(pathToFileURL(join(PLUGIN, 'tools', 'avatar-storyboard-page.mjs')).href);
  const html = avatarStoryboardHtml({ page: 'p', avatar: { name: 'Look A' }, voice: { name: 'V' }, source: { owner: 'o' }, caption: 'c',
    script: { seconds: 3, words: 2 }, presenterImg: 'look.jpg', motion: { prompt: 'She <nods>.', negative: 'People appearing' },
    beats: [{ n: 1, t: [0, 3], layout: 'avatar-only', says: 'Hi.', clip: null, on_screen: '' }] });
  assert.match(html, /<img src="look\.jpg" alt="Look A">/);
  assert.match(html, /How the presenter moves/);
  assert.match(html, /She &lt;nods&gt;\./);
  assert.match(html, /Avoid \(sent in the same box\)<\/span>People appearing/);
});
