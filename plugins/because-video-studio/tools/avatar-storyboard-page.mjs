// The storyboard page of an avatar-led reel (tools/avatar-reel.mjs storyboard): the one stop before any paid HeyGen render.
// Editors look, they do not read, so every beat is a phone frame showing what is on screen (the presenter, their clip
// moving, or a graphics card) with the on-screen words where they will sit, beside the presenter's exact line, the
// clip's in and out points, and the beat's time. The caption with the credit and the render length close the page.
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LAYOUT = { 'avatar-only': 'Presenter on screen', 'source-clip': 'Their clip · presenter voice', design: 'Graphics · presenter voice' };
const PERSON = '<svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 21c1.5-4.5 4.5-6.5 8-6.5s6.5 2 8 6.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

// sb: { page, avatar:{name}, voice:{name}, source:{url, owner}, angle, caption, collab, script:{seconds, words},
//       beats:[{ n, t, layout, says, clip:[a,b]|null, note, on_screen, clipVideo, clipImg }] }
export function avatarStoryboardHtml(sb) {
  const beats = sb.beats ?? [];
  const cards = beats.map((b) => {
    const n = String(b.n).padStart(2, '0');
    const screen = b.layout === 'source-clip'
      ? (b.clipVideo ? `<video src="${esc(b.clipVideo)}" poster="${esc(b.clipImg ?? '')}" muted loop autoplay playsinline></video>` : b.clipImg ? `<img src="${esc(b.clipImg)}" alt="">` : '')
        + `<span class="credit">Video: @${esc(sb.source?.owner)}</span>`
      : b.layout === 'design' ? `<div class="ph design"><b>${esc(b.on_screen || sb.angle || '')}</b></div>`
      : `<div class="ph presenter">${PERSON}<b>${esc(sb.avatar?.name)}</b><span>presenter</span></div>`;
    const words = b.on_screen && b.layout !== 'design' ? `<p class="words">${esc(b.on_screen)}</p>` : '';
    const clipChip = b.clip ? `<span class="chip clip">Source ${b.clip[0].toFixed(1)} → ${b.clip[1].toFixed(1)} s</span>` : '';
    return `<article class="card k-${esc(b.layout)}">
<div class="frame">${screen}${words}<p class="cap">${esc(b.says)}</p></div>
<div class="side"><header><span class="n">${n}</span><span class="chip">${b.t[0].toFixed(1)}–${b.t[1].toFixed(1)} s</span></header>
<p class="kind">${esc(LAYOUT[b.layout] ?? b.layout)}</p>
<blockquote>“${esc(b.says)}”</blockquote>
${clipChip}${b.on_screen ? `<p class="os"><span>On screen</span>${esc(b.on_screen)}</p>` : ''}${b.dropped ? `<p class="note drop">${esc(b.dropped)}</p>` : ''}${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}</div>
</article>`;
  }).join('\n');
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
.side header{display:flex;align-items:center;gap:8px}.n{font:700 15px ui-monospace,monospace}
.chip{font:12px ui-monospace,monospace;color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:1px 8px;display:inline-block}
.chip.clip{color:var(--clip);border-color:var(--clip);margin:8px 0 0}
.kind{margin:8px 0 4px;font-size:12px;font-weight:600;color:var(--acc)}.k-source-clip .kind{color:var(--clip)}.k-design .kind{color:var(--design)}
blockquote{margin:0;font-size:17px;line-height:1.35;font-weight:600}
.os{margin:10px 0 0;font-size:14px}.os span,.note::before{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut)}
.note{margin:8px 0 0;font-size:13px;color:var(--mut)}.drop{color:#c2410c}
.foot{margin-top:28px;display:grid;grid-template-columns:2fr 1fr;gap:16px}.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}
.box h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut);margin:0 0 8px}.box p{margin:0;white-space:pre-wrap}
.render b{font-size:22px;display:block}
@media (max-width:640px){.grid{grid-template-columns:1fr}.card{grid-template-columns:120px 1fr}.foot{grid-template-columns:1fr}}
</style>
<div class="wrap"><h1>@${esc(sb.page)}</h1><p class="sub">${esc(sb.angle)}</p>
<div class="who"><span>Presenter: ${esc(sb.avatar?.name)}</span><span>Voice: ${esc(sb.voice?.name)}</span><span>${beats.length} beats · about ${esc(sb.script?.seconds)} s spoken</span><span>B-roll: @${esc(sb.source?.owner)}</span></div>
<div class="grid">${cards}</div>
<div class="foot"><div class="box"><h2>Instagram caption (not posted by the studio)</h2><p>${esc(sb.caption)}</p>${sb.collab ? `<p class="note">${esc(sb.collab)}</p>` : ''}</div>
<div class="box render"><h2>HeyGen render, after your approval</h2><b>about ${esc(sb.script?.seconds)} s</b><span class="note">${esc(sb.script?.words)} words of presenter, one render</span></div></div></div>
</html>`;
}
