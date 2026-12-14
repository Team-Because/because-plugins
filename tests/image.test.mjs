// The image tool (tools/image.mjs): the Codex request, saving the options, plain-words failures, and the finish page.
// Codex itself is replaced by a stand-in, so this runs without a ChatGPT login; the real run is checked by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const TOOL = join(import.meta.dirname, '..', 'plugins', 'because-video-studio', 'tools', 'image.mjs');
const I = await import(pathToFileURL(TOOL).href);
const unix = process.platform !== 'win32';

function fakeCodex(dir, behaviour) {
  const f = join(dir, 'fake-codex');
  writeFileSync(f, `#!/usr/bin/env node
const a = process.argv.slice(2), dir = a[a.indexOf('-C') + 1], prompt = require('fs').readFileSync(0, 'utf8');
require('fs').writeFileSync(require('path').join(dir, 'prompt-seen.txt'), prompt + ' last-arg:' + a.at(-1));
${behaviour}
`);
  chmodSync(f, 0o755);
  return f;
}
const make = (codex, out, extra = []) => spawnSync(process.execPath, [TOOL, 'make', '--out', out, '--size', '4x5', '--n', '2', '--prompt', 'a sunlit classroom', ...extra],
  { env: { ...process.env, CODEX: codex }, encoding: 'utf8' });

test('the Codex request asks for the right shape and leaves words and logos out', () => {
  const p = I.codexPrompt('a sunlit classroom', '4x5', 'option-1.png');
  assert.match(p, /image generation tool/);
  assert.match(p, /4:5/);
  assert.match(p, /Leave out all text, letters, numbers, watermarks and logos/);
  assert.match(p, /option-1\.png/);
});

test('make saves one picture per option', { skip: !unix && 'the stand-in is a Unix script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-')), out = join(dir, 'out');
  const codex = fakeCodex(dir, `const file = prompt.match(/as (\\S+\\.png)/)[1];
require('fs').writeFileSync(require('path').join(dir, file), Buffer.alloc(4096, 1));`);
  const r = make(codex, out);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(out, 'option-1.png')) && existsSync(join(out, 'option-2.png')));
  const seen = readFileSync(join(out, 'prompt-seen.txt'), 'utf8');
  assert.match(seen, /sunlit classroom/);
  assert.match(seen, /last-arg:-$/, 'the prompt goes in on stdin, never on the command line');
});

test('a Codex that is not signed in gives a plain next step, not a stack trace', { skip: !unix && 'the stand-in is a Unix script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-'));
  const r = make(fakeCodex(dir, `console.error('Not logged in. Please run codex login'); process.exit(1);`), join(dir, 'out'));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /not signed in: run `codex login`/);
});

test('the finish page is the exact size, with the real logo and escaped words', () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-')), pic = join(dir, 'p.png'), logo = join(dir, 'logo.png');
  writeFileSync(pic, Buffer.alloc(10)); writeFileSync(logo, Buffer.alloc(10));
  const html = I.finishHtml({ picture: pic, size: '9x16', logo, corner: 'tl', headline: 'Fees <b>& more</b>', color: '#013CB2' });
  assert.match(html, /width:1080px;height:1920px/);
  assert.match(html, /<img class="logo" src="data:image\/png;base64,/);
  assert.match(html, /Fees &lt;b&gt;&amp; more&lt;\/b&gt;/);
  assert.match(html, /top:\d+px;left:\d+px/);
  assert.deepEqual(I.SIZES['16x9'], [1920, 1080]);
});

test('auto uses what setup switched on, Codex first; a named engine is used alone', () => {
  assert.deepEqual(I.engines('auto', { codex: true, grok: true }), ['codex', 'grok']);
  assert.deepEqual(I.engines('auto', { grok: true }), ['grok']);
  assert.deepEqual(I.engines('auto', {}), ['codex']);
  assert.deepEqual(I.engines('grok', { codex: true }), ['grok']);
  assert.throws(() => I.engines('other', {}), /--engine/);
});

test('Grok runs with the image tool and reading only', () => {
  const a = I.GROK_ARGS.join(' ');
  assert.match(a, /--tools GenerateImage,Read /);
  assert.match(a, /--deny Bash\(\*\)/);
  assert.match(a, /--deny MCPTool\(\*\)/);
  assert.match(a, /--disable-web-search/);
});

// The stand-in saves the picture in its own folder and replies with the path, as Grok's image tool does
const grokSaves = `const where = require('path').join(require('os').tmpdir(), 'grok-own-' + process.pid + '.png');
require('fs').writeFileSync(where, Buffer.alloc(4096, 2)); console.log(where);`;
function fakeGrok(dir, behaviour) {
  const f = join(dir, 'fake-grok');
  writeFileSync(f, `#!/usr/bin/env node
const prompt = require('fs').readFileSync(0, 'utf8');
${behaviour}
`);
  chmodSync(f, 0o755);
  return f;
}
const withEnv = (env, out, extra) => spawnSync(process.execPath, [TOOL, 'make', '--out', out, '--size', '4x5', '--prompt', 'a sunlit classroom', ...extra],
  { env: { ...process.env, ...env }, encoding: 'utf8' });

test('Grok pictures are brought from its own folder under the name asked for', { skip: !unix && 'the stand-in is a Unix script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-')), out = join(dir, 'out');
  const r = withEnv({ GROK: fakeGrok(dir, grokSaves), HOME: dir }, out, ['--engine', 'grok', '--n', '2']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(existsSync(join(out, 'option-1.png')) && existsSync(join(out, 'option-2.png')));
  assert.match(r.stdout, /\(Grok, /);
});

test('with both set up, a picture Codex cannot make is made by Grok', { skip: !unix && 'the stand-in is a Unix script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-')), out = join(dir, 'out');
  mkdirSync(join(dir, '.because-video-studio'));
  writeFileSync(join(dir, '.because-video-studio', 'config.json'), '{"codex":true,"grok":true}');
  const codex = fakeCodex(dir, `console.error('usage limit reached'); process.exit(1);`);
  const r = withEnv({ CODEX: codex, GROK: fakeGrok(dir, grokSaves), HOME: dir }, out, ['--n', '1']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Trying Grok/);
  assert.ok(existsSync(join(out, 'option-1.png')));
});

test('a Grok that cannot make pictures says so plainly, and a reference is never taken as the result', { skip: !unix && 'the stand-in is a Unix script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'img-')), out = join(dir, 'out'), ref = join(dir, 'product.png');
  writeFileSync(ref, Buffer.alloc(4096, 3));
  const grok = fakeGrok(dir, `console.log('Image generation failed with an error and no file was saved. Source: ${ref}');`);
  const r = withEnv({ GROK: grok, HOME: dir }, out, ['--engine', 'grok', '--n', '1', '--ref', ref]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /paid Grok plan/);
  assert.ok(!existsSync(join(out, 'option-1.png')));
});
