// The storyboard page of an avatar-led reel (tools/avatar-reel.mjs storyboard): the one stop before any paid HeyGen render.
// Editors look, they do not read, so every beat is a phone frame showing what is on screen (the presenter, their clip
// moving, or a graphics card) with the on-screen words where they will sit, beside the presenter's exact line, the
// clip's in and out points, and the beat's time. The caption with the credit and the render length close the page.
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LAYOUT = { 'avatar-only': 'Presenter on screen', 'source-clip': 'Their clip · presenter voice', design: 'Graphics · presenter voice' };
const PERSON = '<svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 21c1.5-4.5 4.5-6.5 8-6.5s6.5 2 8 6.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

// What the script check changed, and what it still finds. Nothing to say, no box.
function scriptBox(c) {
  if (!c || !(c.problems?.length || c.fixed?.length)) return '';
  return `<div class="box check"><h2>Script check, the page's own rules</h2><ul>${(c.problems ?? []).map((p) => `<li class="bad">${esc(p.where)}: ${esc(p.why)}. ${p.line ? `“${esc(p.line)}” ` : ''}<b>Fix:</b> ${esc(p.fix)}</li>`).join('')}${(c.fixed ?? []).map((f) => `<li>Beat ${esc(f.beat)}: <s>${esc(f.before)}</s><br>${esc(f.after)}${f.why ? ` <span class="sub">(${esc(f.why)})</span>` : ''}</li>`).join('')}</ul></div>`;
}

// Facts that rest on the picture alone: the stills themselves, so a person sees what the line stands on.
const SAY = { yes: 'Seen on the marked still', no: 'NOT in the picture: take this out of the script', out: 'Taken out of the script' };
function seenBox(rows) {
  if (!rows?.length) return '';
  return `<div class="box check seen"><h2>Seen only in their post, not in their caption: look at each still</h2>${rows.map((f) => `<div class="fact"><p${f.state === 'yes' ? '' : ' class="bad"'}><b>${esc(f.fact)}</b> · ${esc(SAY[f.state] ?? 'Not looked at yet')}</p>${f.note ? `<p class="sub">The still shows: ${esc(f.note)}</p>` : ''}${f.state === 'no' && f.b1 ? `<p class="sub">B1 had read it as: ${esc(f.b1)}</p>` : ''}${f.state === 'out' ? '' : `<div class="stills">${f.stills.map((x) => `<figure${x.file === f.still ? ' class="on"' : ''}><img src="seen-${esc(x.file)}" alt=""><figcaption>${x.t === null ? 'their photo' : `${esc(x.t.toFixed(1))} s`}</figcaption></figure>`).join('')}</div>`}</div>`).join('')}</div>`;
}

// sb: { page, avatar:{name}, presenterImg, logoImg, motion:{prompt, negative}, voice:{name}, voiceFile, layout:'full'|'split', notes:[], source:{url, owner}, angle, caption, collab, script:{seconds, words},
//       beats:[{ n, t, layout, says, clip:[a,b]|null, clips:[[a,b]], captions:[], note, on_screen, clipVideo, clipImg }] }
export function avatarStoryboardHtml(sb) {
  const beats = sb.beats ?? [];
  const split = sb.layout === 'split';
  const cards = beats.map((b) => {
    const n = String(b.n).padStart(2, '0');
    const screen = b.layout === 'source-clip'
      ? (b.clipVideo ? `<video src="${esc(b.clipVideo)}" poster="${esc(b.clipImg ?? '')}" muted loop autoplay playsinline></video>` : b.clipImg ? `<img src="${esc(b.clipImg)}" alt="">` : '')
        + `<span class="credit">${sb.source?.kind === 'image' ? 'Photo' : 'Video'}: @${esc(sb.source?.owner)}</span>`
      : b.layout === 'design' && split && sb.logoImg && b === beats[beats.length - 1] ? `<div class="ph logo"><img src="${esc(sb.logoImg)}" alt="logo card"></div>`
      : b.layout === 'design' ? `<div class="ph design"><b>${esc(b.on_screen || sb.angle || '')}</b></div>`
      : sb.presenterImg ? `<img src="${esc(sb.presenterImg)}" alt="${esc(sb.avatar?.name)}"><span class="credit look">${esc(sb.avatar?.name)}</span>`
      : `<div class="ph presenter">${PERSON}<b>${esc(sb.avatar?.name)}</b><span>presenter</span></div>`;
    const top = split && b.layout === 'source-clip' && !b.wide;   // their clip over the presenter, captions on the join
    const lower = top ? `<div class="low">${sb.presenterImg ? `<img src="${esc(sb.presenterImg)}" alt="${esc(sb.avatar?.name)}">` : `<div class="ph presenter">${PERSON}</div>`}</div>` : '';
    const caps = b.captions ?? [];
    const words = !split && b.on_screen && b.layout !== 'design' ? `<p class="words">${esc(b.on_screen)}</p>` : '';
    const clipChip = b.clip && sb.source?.kind === 'image' ? '<span class="chip clip">Their photo, moving slowly</span>' : b.clip ? `<span class="chip clip">Source ${(b.clips ?? [b.clip]).map(([a, z]) => `${a.toFixed(1)} → ${z.toFixed(1)}`).join(', ')} s</span>` : '';
    const cap = split ? (caps.length ? `<p class="pill">${esc(caps[0])}</p>` : '') : `<p class="cap">${esc(caps.length ? caps.join(' ') : b.says)}</p>`;
    return `<article class="card k-${esc(b.layout)}">
<div class="frame${top ? ' split' : ''}">${top ? `<div class="up">${screen}</div>${lower}` : screen}${words}${cap}</div>
<div class="side"><header><span class="n">${n}</span><span class="chip">${b.t[0].toFixed(1)}–${b.t[1].toFixed(1)} s</span></header>
<p class="kind">${esc(top ? 'Split screen: their clip above, presenter below' : b.wide ? 'Their clip full screen, presenter heard' : LAYOUT[b.layout] ?? b.layout)}</p>
<blockquote>“${esc(b.script ?? b.says)}”</blockquote>${b.script && b.script !== b.says ? `<p class="note voice">${esc(b.says)}</p>` : ''}
${clipChip}${caps.length ? `<p class="os"><span>Captions</span>${caps.map(esc).join(' / ')}</p>` : ''}${b.on_screen && !split ? `<p class="os"><span>On screen</span>${esc(b.on_screen)}</p>` : ''}${b.dropped ? `<p class="note drop">${esc(b.dropped)}</p>` : ''}${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}</div>
</article>`;
  }).join('\n') + (sb.blank_end ? `
<article class="card k-end"><div class="frame"><div class="ph end">${sb.logoImg ? `<img src="${esc(sb.logoImg)}" alt="logo">` : ''}${sb.news ? `<b>@${esc(sb.page)}</b>` : ''}</div></div>
<div class="side"><p class="kind">End card, the same on every reel</p><p class="note">${sb.logoImg ? 'The logo' : 'Empty: the editor adds the logo'}, after the last word</p></div></article>` : '');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Avatar Reel Storyboard</title>
<style>
:root{--bg:#f2f1ee;--card:#fff;--fg:#141413;--mut:#6b6a66;--line:#dedcd6;--acc:#2f6fe4;--clip:#0f8a5f;--design:#8b5cf6}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0e0e0d;--card:#191917;--fg:#eeece6;--mut:#9b9992;--line:#2c2b28;--acc:#7aa5ff;--clip:#4fd1a1;--design:#b79cff}}
:root[data-theme="dark"]{--bg:#0e0e0d;--card:#191917;--fg:#eeece6;--mut:#9b9992;--line:#2c2b28;--acc:#7aa5ff;--clip:#4fd1a1;--design:#b79cff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 -apple-system,system-ui,"Segoe UI",sans-serif}
.wrap{max-width:1100px;margin:0 auto;padding:24px 16px 64px}h1{font-size:24px;margin:0 0 4px}.sub{color:var(--mut);margin:0 0 20px}
.who{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 24px}.who span{border:1px solid var(--line);border-radius:999px;padding:3px 12px;font-size:13px;background:var(--card)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(430px,1fr));gap:16px}
.card{display:grid;grid-template-columns:170px 1fr;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
.frame{position:relative;aspect-ratio:9/16;background:#000;border-radius:10px;overflow:hidden}
.frame video,.frame img{width:100%;height:100%;object-fit:cover;display:block}
.ph{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px;text-align:center;color:#e9e7e1;font-size:12px;background:linear-gradient(#2a2a28,#121211)}
.ph.presenter{justify-content:flex-start;padding-top:26%}.ph b{font-size:13px}.ph.design{background:var(--design);color:#fff}.ph.design b{font-size:16px;line-height:1.2}
.words{position:absolute;left:8%;right:8%;top:12%;margin:0;text-align:center;color:#fff;font:800 13px/1.2 system-ui;text-shadow:0 1px 3px rgba(0,0,0,.85)}
.cap{position:absolute;left:6%;right:6%;top:62%;margin:0;text-align:center;color:#fff;font:700 10px/1.25 system-ui;text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.7)}
.credit{position:absolute;left:6px;bottom:6px;font:600 9px system-ui;color:#fff;background:rgba(0,0,0,.45);padding:1px 5px;border-radius:4px}
.split .up,.split .low{position:absolute;left:0;right:0;height:50%;overflow:hidden}.split .up{top:0}.split .low{top:50%}.split .low img{height:200%;margin-top:-37%}.split .up .credit{top:6px;bottom:auto}
.ph.logo{background:#fff}.ph.logo img{width:65%;height:auto;object-fit:contain;margin-top:-35%}
.pill{position:absolute;left:50%;top:77%;transform:translate(-50%,-50%);margin:0;background:#fff;color:#111;border-radius:4px;padding:3px 7px;font:800 9px system-ui;white-space:nowrap}.split .pill{top:50%}
audio{width:100%;margin-top:10px}.warn{margin:0 0 20px;padding-left:20px;color:#c2410c;font-size:14px}
.side header{display:flex;align-items:center;gap:8px}.n{font:700 15px ui-monospace,monospace}
.chip{font:12px ui-monospace,monospace;color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:1px 8px;display:inline-block}
.chip.clip{color:var(--clip);border-color:var(--clip);margin:8px 0 0}
.kind{margin:8px 0 4px;font-size:12px;font-weight:600;color:var(--acc)}.k-source-clip .kind{color:var(--clip)}.k-design .kind{color:var(--design)}
blockquote{margin:0;font-size:17px;line-height:1.35;font-weight:600}
.os{margin:10px 0 0;font-size:14px}.os span,.note::before{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut)}
.note{margin:8px 0 0;font-size:13px;color:var(--mut)}.drop{color:#c2410c}.voice::before{content:'Spelled for the voice'}.check{margin:0 0 20px}.check li{margin:0 0 10px}.check ul{margin:0;padding-left:18px}.check s{color:var(--mut)}.check .bad{color:#c2410c}
.fact{margin:0 0 16px}.fact p{margin:0 0 4px}.fact .bad{color:#c2410c}.stills{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;max-width:1000px}.stills figure{margin:0;border:3px solid transparent;border-radius:10px;overflow:hidden;max-width:240px}.stills .on{border-color:var(--clip)}.stills img{width:100%;display:block}.stills figcaption{font:12px ui-monospace,monospace;color:var(--mut);padding:2px 6px}
.foot{margin-top:28px;display:grid;grid-template-columns:2fr 1fr;gap:16px}.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.box h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut);margin:0 0 8px}.box p{margin:0;white-space:pre-wrap}
.render b{font-size:22px;display:block}.credit.look{left:auto;right:6px;top:6px;bottom:auto}.ph.end{background:#f6f1e7;color:#1b1b1a}.ph.end img{width:65%;height:auto;object-fit:contain}
.motion{margin-top:16px}.motion p{font-size:14px}.motion .neg{margin-top:10px;color:var(--mut)}.motion .neg span{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em}
@media (max-width:640px){.grid{grid-template-columns:1fr}.card{grid-template-columns:120px 1fr}.foot{grid-template-columns:1fr}}
</style>
<div class="wrap"><h1>@${esc(sb.page)}</h1><p class="sub">${esc(sb.angle)}</p>
<div class="who"><span>Presenter: ${esc(sb.avatar?.name)}</span><span>Voice: ${esc(sb.voice?.name)}</span><span>${beats.length} beats · about ${esc(sb.script?.seconds)} s spoken</span><span>${split ? 'Split screen' : 'Full screen'}</span><span>B-roll: @${esc(sb.source?.owner)}</span></div>
${sb.notes?.length ? `<ul class="warn">${sb.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${scriptBox(sb.script_check)}${seenBox(sb.seen)}<div class="grid">${cards}</div>
<div class="foot"><div class="box"><h2>Instagram caption (not posted by the studio)</h2><p>${esc(sb.caption)}</p>${sb.ai_text === 'off' ? '<p class="note">No AI text on this page: whoever posts it switches on the platform\'s AI label.</p>' : ''}${sb.collab ? `<p class="note">${esc(sb.collab)}</p>` : ''}</div>
<div class="box render"><h2>HeyGen render, after your approval</h2><b>about ${esc(sb.script?.seconds)} s</b><span class="note">${esc(sb.script?.words)} words of presenter, one render</span>${sb.voiceFile ? `<audio controls src="${esc(sb.voiceFile)}"></audio><span class="note">The finished voice. Listen for the accent, every name, and energy.</span>` : ''}</div></div>
${sb.motion ? `<div class="box motion"><h2>How the presenter moves (HeyGen motion prompt)</h2><p>${esc(sb.motion.prompt)}</p><p class="neg"><span>Avoid (sent in the same box)</span>${esc(sb.motion.negative)}</p></div>` : ''}</div>
</html>`;
}
