#!/usr/bin/env node
// Checks a HeyGen photo-avatar motion prompt against the rules in skills/heygen-motion: only the presenter moves (no
// background people, breeze, leaves or shifting light), camera locked, text and logos sharp, short, gestures with a rest,
// empty spaces kept empty, one Avoid line. A prompt file is markdown with `**Prompt:** ...` and `**Avoid:** ...` (bold
// optional; the older `**Negative:**` label is read too). HeyGen has one text box, so the Avoid line is sent inside it.
//
//   node tools/heygen-motion.mjs check <file.md>      errors stop a render; warnings are worth a second look
//
// Used by tools/avatar-reel.mjs (motion) before any paid render.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The paragraph after a "Prompt:" or "Negative:" label, up to a blank line or the next label.
function section(text, label) {
  const m = String(text ?? '').match(new RegExp(`^\\s*(?:\\*\\*)?${label}:?(?:\\*\\*)?:?[ \\t]*([\\s\\S]*?)(?=\\n\\s*\\n|\\n\\s*(?:\\*\\*)?(?:Prompt|Negative|Avoid)\\b|\\n\\s*>|$(?![\\s\\S]))`, 'mi'));
  return m ? m[1].replace(/\s*\n\s*/g, ' ').trim() : '';
}

export function parseMotion(text) {
  let prompt = section(text, 'Prompt'), negative = section(text, 'Avoid') || section(text, 'Negative');
  const at = prompt.search(/\bAvoid:/);                       // written inside the prompt, as it is sent
  if (at >= 0) { negative ||= prompt.slice(at + 6).trim(); prompt = prompt.slice(0, at).trim(); }
  return { prompt, negative };
}

// The one text box HeyGen has: the prompt, then its Avoid line.
export const withAvoid = ({ prompt = '', negative = '' } = {}) => (negative ? `${prompt.trim()} Avoid: ${negative.trim().replace(/[.\s]*$/, '')}.` : prompt.trim());

const sentences = (s) => s.split(/(?<=[.!?])\s+/);

export function motionCheck({ prompt = '', negative = '' } = {}) {
  const errors = [], warnings = [], p = prompt.trim(), n = negative.trim();
  const words = p ? p.split(/\s+/).length : 0;
  if (!p) errors.push('no prompt: write one paragraph with the template');
  if (!n) errors.push('no Avoid line: end with one line of what could go wrong in this shot');
  if (!p) return { ok: false, errors, warnings, words };

  // 1. only the presenter moves: never ask for background people, not even the ones in the photo
  const crowd = /\b(people|person|crowds?|pedestrians?|passers?-?by|students|children|kids|figures?|someone|visitors?|customers?)\b/i;
  const move = /\b(walk\w*|pass\w*|stroll\w*|appear\w*|arriv\w*|enter\w*|cross\w*|mov\w*|bustl\w*|chat\w*|go(?:es|ing)? by)\b/i;
  const none = /\b(nobody|no one|no people|no person|without)\b/i;
  for (const s of sentences(p))
    if (crowd.test(s) && move.test(s) && !none.test(s))
      errors.push(`rule 1: this asks for people moving in the background, and HeyGen invents them ("${s.slice(0, 90)}"). Say nobody appears; people in the photo itself: use a still without them`);

  // 2. the background stays completely still, and the camera is locked
  const thing = /\b(leaf|leaves|trees?|branch(?:es)?|plants?|palms?|creepers?|flowers?|curtains?|flags?|buntings?|lanterns?|water|clouds?|traffic|vehicles?|shadows?|sunlight|daylight|background|(?:wall|warm|soft|evening|dappled) light)\b/i;
  const stir = /\b(sway\w*|stirs?|stirring|flutter\w*|drift\w*|shift\w*|trembl\w*|swing\w*|rippl\w*|flicker\w*|nod|rustl\w*|mov(?:es?|ing)|glow\w*|alive)\b/i;
  for (const s of p.split(/[.;,:]|\bwhile\b/))
    if (thing.test(s) && stir.test(s) && !/\b(still|steady|never|no|not|nothing|without)\b/i.test(s))
      errors.push(`rule 2: the background is asked to move ("${s.trim().slice(0, 90)}"). Only the presenter moves; a moving background is what looks fake`);
  if (!/\bstays?\b[^.]*\bstill\b/i.test(p)) errors.push('rule 2: say the background stays completely still');
  if (/\bhandheld\b/i.test(p) || /\b(slight|gentle|subtle|soft|noticeable)\s+(?:handheld\s+)?sway/i.test(p))
    errors.push('rule 2: a handheld or swaying camera moves the whole background. Lock it: "Camera locked on a tripod: no zoom, no cuts, no sway."');

  // 3. lock text and logos
  const texty = /\b(signs?|signage|logos?|text|billboards?|standees?|screens?|prints?|letter\w*|numbers?|banners?|posters?|boards?)\b/i.test(p);
  if (texty && !/still and sharp/i.test(p)) errors.push('rule 3: say the text, logos and signs "stay still and sharp"');
  if (texty && n && !/warped/i.test(n)) warnings.push('rule 3: put the warped text or logo in the Avoid line');

  // 4. short beats long
  if (words > 260) errors.push(`rule 4: ${words} words; HeyGen garbles a wall of instructions. Keep it to one paragraph of about 100-180`);
  else if (words > 180 || words < 100) warnings.push(`rule 4: ${words} words; about 100-180 works best`);
  if (/\n\s*\n/.test(prompt)) warnings.push('rule 4: one flowing paragraph, not several');

  // 5. gestures need a rhythm and a rest
  if (!/gestur/i.test(p)) warnings.push('rule 5: describe the hand gestures (open palm, soft finger movements)');
  else if (!/relax|between thoughts|\brest|clasp|lap\b/i.test(p)) warnings.push('rule 5: end the gesture with a return to rest ("then relaxes", "between thoughts")');

  if (/\bhead tilts?\b|\btilts? (?:her|his|their) head\b/i.test(p) && !/slight|gentle|few degrees|small/i.test(p))
    warnings.push('rule 5: a head tilt needs "slight" and "returns to centre", or the head swings');
  if (/\b(cross\w*|uncross\w*|readjust\w*|chang\w*) (?:her|his|their) (?:crossed )?legs?\b|\btaps? (?:her|his|their) knee\b|\bleans? forward\b/i.test(p))
    warnings.push('rule 5: HeyGen mostly ignored a leg change, a knee tap and a lean; drop it and give the words to one clear gesture');

  // 6. empty spaces invite ghosts
  const spot = p.match(/\b(shelter|bench|corridor|doorway|door|stairs?|staircase|desk|chairs?|armchair|reception|room|lounge|classroom|hall|lobby|counter)\b/i);
  if (spot && !/stays? empty|remains? empty|nobody (?:else )?(?:appears|enters)/i.test(p))
    warnings.push(`rule 6: the ${spot[1].toLowerCase()} invites ghosts; say it "stays empty" and name it in the Avoid line`);

  // camera and the negative's basics
  if (!/no zoom/i.test(p) || !/no cuts/i.test(p)) warnings.push('end with the camera: "Camera locked on a tripod: no zoom, no cuts."');
  if (n && !/people appearing/i.test(n)) errors.push('the Avoid line must name "people appearing"');
  if (n && !/stiff|looping/i.test(n)) warnings.push('add "stiff or looping gestures" to the Avoid line');
  return { ok: errors.length === 0, errors, warnings, words };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd !== 'check' || !file) { console.log('usage: node tools/heygen-motion.mjs check <file.md>'); process.exit(1); }
  const r = motionCheck(parseMotion(readFileSync(file, 'utf8')));
  for (const e of r.errors) console.log('ERROR  ' + e);
  for (const w of r.warnings) console.log('WARN   ' + w);
  console.log(`${r.ok ? 'OK' : 'FIX'}: ${r.words} words, ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
  process.exit(r.ok ? 0 : 1);
}
