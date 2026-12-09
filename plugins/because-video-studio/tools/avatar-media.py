#!/usr/bin/env python3
"""Media for an avatar-led reel (tools/avatar-reel.mjs runs these; skill: skills/avatar-reel).

  <python> tools/avatar-media.py sheet <video>      measure source/source.mp4 -> docs/source.json, a timed contact sheet
                                                    (source/sheet.jpg) and a strip of frames per claimed clip (source/beat-NN.jpg)
  <python> tools/avatar-media.py preview <video>    storyboard/clip-NN.mp4 + .jpg for every beat with a checked clip
  <python> tools/avatar-media.py cut <video> [--draft]
        heygen/presenter.mp4 is the main track (its voice runs the whole reel). Each beat is found in the presenter's speech
        (Whisper word times matched to the script, so captions use the script's own spelling), the source clips and
        graphics cards cut in over it with tools/edit/edl.py, bold captions on top, then the on-screen words and the source
        credit. Writes out/<client>-<slug>-9x16.mp4, out/caption.txt (with the credit), docs/timing.json, and runs
        tools/edit/final_check.py. Nothing is posted anywhere.
<video> is clients/<client>/videos/<slug>. Brand look comes from the workspace: clients/<client>/avatar.json "look",
then clients/<client>/brand/brand.json, then plain defaults.
"""
import difflib, json, math, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
STUDIO = HERE.parent
W, H = 1080, 1920


def ffprobe(src):
    d = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', str(src)],
                                  capture_output=True, text=True).stdout or '{}')
    v = next((s for s in d.get('streams', []) if s.get('codec_type') == 'video'), {})
    w, h = v.get('width', 0), v.get('height', 0)
    for sd in v.get('side_data_list', []) or []:
        if abs(int(sd.get('rotation', 0) or 0)) in (90, 270): w, h = h, w
    num, _, den = (v.get('avg_frame_rate') or '30/1').partition('/')
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    return {'duration': float(d.get('format', {}).get('duration', 0) or 0), 'w': w, 'h': h, 'fps': round(fps, 3),
            'audio': any(s.get('codec_type') == 'audio' for s in d.get('streams', []))}


def frame(src, t, out, width=240):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{max(t, 0):.3f}', '-i', str(src), '-frames:v', '1',
                    '-vf', f'scale={width}:-2', str(out)], check=False)
    return Path(out).exists()


def labelled_grid(items, out, cols=8):
    """items: [(image path, label)] -> one sheet, label under each frame."""
    from PIL import Image, ImageDraw
    ims = [(Image.open(p).convert('RGB'), lab) for p, lab in items if Path(p).exists()]
    if not ims: return False
    cw = max(i.width for i, _ in ims); ch = max(i.height for i, _ in ims) + 22
    rows = math.ceil(len(ims) / cols); sheet = Image.new('RGB', (cw * min(cols, len(ims)), ch * rows), (30, 30, 30))
    d = ImageDraw.Draw(sheet)
    for k, (im, lab) in enumerate(ims):
        x, y = (k % cols) * cw, (k // cols) * ch
        sheet.paste(im, (x, y)); d.text((x + 4, y + im.height + 4), lab, fill=(255, 220, 60))
    sheet.save(out, quality=82)
    return True


def sheet(vd):
    src = vd / 'source' / 'source.mp4'
    if not src.exists(): sys.exit(f'no source video at {src}')
    p = ffprobe(src)
    if p['duration'] <= 0: sys.exit('the source file has no length: is it a video? Ask for the source file again.')
    (vd / 'docs' / 'source.json').write_text(json.dumps(p, indent=1))
    dur = p['duration']; step = max(0.5, math.ceil(dur / 48 * 2) / 2)
    with tempfile.TemporaryDirectory() as tmp:
        items, t, k = [], 0.0, 0
        while t < dur - 0.05 and k < 48:
            f = Path(tmp) / f's{k:02d}.jpg'
            if frame(src, t, f): items.append((f, f'{t:.1f}s'))
            t += step; k += 1
        labelled_grid(items, vd / 'source' / 'sheet.jpg')
        brief = json.loads((vd / 'docs' / 'avatar-brief.json').read_text(encoding='utf-8'))
        for i, b in enumerate(brief['beats']):
            if b.get('use') != 'source-clip': continue
            a, e = (b.get('range') or [0, min(dur, 6)])
            e = min(e, dur)
            if e - a < 0.5: a, e = max(dur - 3, 0), dur        # starts past the end: show the last seconds, the labels say so
            items = []
            for j in range(6):
                tt = a + (e - a) * (j + 0.5) / 6; f = Path(tmp) / f'b{i:02d}{j}.jpg'
                if frame(src, tt, f, 300): items.append((f, f'{tt:.1f}s'))
            labelled_grid(items, vd / 'source' / f'beat-{i + 1:02d}.jpg', cols=6)
    print(f'source: {dur:.1f} s, {p["w"]}x{p["h"]}; sheet every {step:g} s')


def preview(vd):
    sb = json.loads((vd / 'docs' / 'storyboard.json').read_text(encoding='utf-8')); src = vd / 'source' / 'source.mp4'
    out = vd / 'storyboard'; out.mkdir(exist_ok=True)
    cover = 'scale=360:640:force_original_aspect_ratio=increase,crop=360:640'
    for b in sb['beats']:
        if not b.get('clip'): continue
        a, e = b['clip']; n = f'{b["n"]:02d}'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.3f}', '-to', f'{e:.3f}', '-i', str(src), '-an', '-vf', cover,
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                        str(out / f'clip-{n}.mp4')], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a + min(0.3, (e - a) / 2):.3f}', '-i', str(src), '-frames:v', '1',
                        '-vf', cover, str(out / f'clip-{n}.jpg')], check=False)


# ---------------------------------------------------------------- where each beat sits in the presenter's speech
def norm(w):
    return re.sub(r'[^\w]', '', str(w).lower())


def align(lines, heard, dur):
    """lines: the presenter's exact line per beat. heard: Whisper words [{w,start,end}]. Returns (beats [(start,end)],
    words [{w,start,end}] with the script's own words, mode). Matched words take Whisper's times; the rest are spread
    between their matched neighbours. Under half matched (another script, such as Hinglish heard as Devanagari): the
    script is spread over the speech by length."""
    words, owner = [], []
    for i, l in enumerate(lines):
        for w in str(l).split():
            words.append(w); owner.append(i)
    n = len(words)
    if not n: return [], [], 'empty'
    t0 = heard[0]['start'] if heard else 0.0
    t1 = heard[-1]['end'] if heard else dur
    anchors = {}
    if heard:
        sm = difflib.SequenceMatcher(None, [norm(w) for w in words], [norm(h['w']) for h in heard], autojunk=False)
        for a, b, size in sm.get_matching_blocks():
            for k in range(size):
                if norm(words[a + k]): anchors[a + k] = (heard[b + k]['start'], heard[b + k]['end'])
    mode = 'matched' if len(anchors) >= n / 2 else 'spread'
    times = [None] * n
    if mode == 'matched':
        for i in range(n):
            if i in anchors: times[i] = anchors[i]; continue
            p = max((k for k in anchors if k < i), default=None); q = min((k for k in anchors if k > i), default=None)
            tp, ip = (anchors[p][1], p) if p is not None else (t0, -1)
            tq, iq = (anchors[q][0], q) if q is not None else (t1, n)
            step = (tq - tp) / max(iq - ip, 1)
            times[i] = (tp + step * (i - ip - 1), tp + step * (i - ip))
    else:
        size = [len(w) + 1 for w in words]; tot = sum(size); acc = 0
        for i, s in enumerate(size):
            times[i] = (t0 + (t1 - t0) * acc / tot, t0 + (t1 - t0) * (acc + s) / tot); acc += s
    first = {}
    for i, o in enumerate(owner): first.setdefault(o, i)
    starts = []
    for b in range(len(lines)):
        i = first.get(b)
        if i is None or i == 0: starts.append(0.0); continue
        starts.append(round((times[i - 1][1] + times[i][0]) / 2, 3))   # the cut sits in the gap between two lines
    beats = [(starts[k], starts[k + 1] if k + 1 < len(starts) else round(dur, 3)) for k in range(len(starts))]
    out = [{'w': w, 'start': round(s, 3), 'end': round(max(e, s + 0.05), 3)} for w, (s, e) in zip(words, times)]
    return beats, out, mode


# ---------------------------------------------------------------- the look, from the workspace
def look(vd, client):
    s = {}
    try: s = json.loads((STUDIO / 'clients' / client / 'avatar.json').read_text(encoding='utf-8')).get('look', {})
    except Exception: pass
    colors = []
    try: colors = json.loads((STUDIO / 'clients' / client / 'brand' / 'brand.json').read_text(encoding='utf-8')).get('colors', [])
    except Exception: pass
    fonts = sorted([*(STUDIO / 'clients' / client / 'brand' / 'fonts').glob('*.[ot]tf')]) if (STUDIO / 'clients' / client / 'brand' / 'fonts').exists() else []
    return {'bg': s.get('card_bg') or (colors[0] if colors else '#111111'), 'fg': s.get('card_fg') or '#FFFFFF',
            'accent': s.get('accent') or '#FFD43B', 'font': str(fonts[0]) if fonts else str(HERE / 'edit' / 'fonts' / 'Inter.ttf')}


def font_at(path, size, weight=800):
    from PIL import ImageFont
    f = ImageFont.truetype(path, size)
    try: f.set_variation_by_axes([32, weight])
    except Exception: pass
    return f


def wrap(d, text, font, width):
    lines, cur = [], ''
    for w in text.split():
        t = (cur + ' ' + w).strip()
        if cur and d.textlength(t, font=font) > width: lines.append(cur); cur = w
        else: cur = t
    return lines + ([cur] if cur else [])


def text_png(path, text, lk, y=0.12, size=64, box=False):
    from PIL import Image, ImageDraw
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font_at(lk['font'], size)
    lines = wrap(d, text, f, W * 0.84); lh = int(size * 1.18); top = int(H * y)
    for k, l in enumerate(lines):
        tw = d.textlength(l, font=f); x = (W - tw) / 2; yy = top + k * lh
        if box: d.rounded_rectangle([x - 22, yy - 10, x + tw + 22, yy + lh + 2], 14, fill=(0, 0, 0, 150))
        d.text((x, yy), l, font=f, fill=lk['fg'], stroke_width=0 if box else max(2, size // 14), stroke_fill='black')
    im.save(path)


def card_png(path, text, lk):
    from PIL import Image, ImageDraw
    im = Image.new('RGB', (W, H), lk['bg']); d = ImageDraw.Draw(im); f = font_at(lk['font'], 96)
    lines = wrap(d, text, f, W * 0.8); lh = 112; top = int(H * 0.36 - len(lines) * lh / 2)
    for k, l in enumerate(lines):
        d.text(((W - d.textlength(l, font=f)) / 2, top + k * lh), l, font=f, fill=lk['fg'])
    im.save(path)


def credit_png(path, owner, lk):
    from PIL import Image, ImageDraw
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font_at(lk['font'], 34, 600)
    t = f'Video: @{owner}'; tw = d.textlength(t, font=f); x, y = 48, int(H * 0.9)
    d.rounded_rectangle([x - 14, y - 8, x + tw + 14, y + 46], 12, fill=(0, 0, 0, 140)); d.text((x, y), t, font=f, fill='white')
    im.save(path)


def py():
    return sys.executable


def cut(vd, draft):
    docs = vd / 'docs'; sb = json.loads((docs / 'storyboard.json').read_text(encoding='utf-8'))
    pres = vd / 'heygen' / 'presenter.mp4'; pp = ffprobe(pres); dur = pp['duration']
    if not pp['audio']: sys.exit('the presenter video has no sound: download HeyGen\'s finished video again')
    tdir = vd / 'heygen' / 'presenter_transcript'; raw = tdir / 'transcript.whisper.json'
    if not raw.exists():
        print('== the presenter\'s word times (Whisper, on this computer)')
        subprocess.run([py(), str(HERE / 'edit' / 'transcribe.py'), str(pres), '--out', str(tdir)], check=True)
        shutil.move(str(tdir / 'transcript.json'), str(raw))
    heard = json.loads(raw.read_text(encoding='utf-8'))['words']
    lines = [b['says'] for b in sb['beats']]
    spans, words, mode = align(lines, heard, dur)
    (tdir / 'transcript.json').write_text(json.dumps({'source': 'script + whisper times', 'engine': 'aligned', 'duration': dur, 'words': words}, indent=1), encoding='utf-8')
    lk = look(vd, sb['client']); work = vd / 'docs' / 'cut-work'; work.mkdir(exist_ok=True)
    src = vd / 'source' / 'source.mp4'; sp = ffprobe(src) if src.exists() else None
    broll, notes, timing = [], [], []
    for b, (s, e) in zip(sb['beats'], spans):
        L = round(e - s, 3); n = f'{b["n"]:02d}'; timing.append({'n': b['n'], 'start': s, 'end': e, 'layout': b['layout']})
        if L <= 0.05: continue
        if b['layout'] == 'source-clip' and b.get('clip') and sp:
            a, z = b['clip']; out = min(z, a + L)
            if out - a < L - 0.05: notes.append(f'beat {b["n"]}: the clip is {z - a:.1f} s, the line is {L:.1f} s, so the presenter shows for the last {L - (out - a):.1f} s')
            vertical = sp['h'] >= sp['w']
            broll.append({'src': f'../source/source.mp4', 'at': s, 'in': a, 'out': round(out, 3), 'crop': 'center' if vertical else 'blur', 'label': f'beat {n}'})
        elif b['layout'] == 'design':
            png = work / f'card-{n}.png'; card_png(png, b.get('on_screen') or sb.get('angle') or '', lk)
            mp4 = work / f'card-{n}.mp4'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-framerate', '30', '-i', str(png), '-t', f'{L:.3f}',
                            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(mp4)], check=True)
            broll.append({'src': f'cut-work/card-{n}.mp4', 'at': s, 'in': 0, 'out': L, 'crop': 'center', 'label': f'beat {n}'})
    base = f'{sb["client"]}-{sb["slug"]}-9x16'
    edl = {'format': '9x16', 'fps': 30, 'output': f'../out/{base}.mp4',
           'clips': [{'src': '../heygen/presenter.mp4', 'in': 0, 'out': round(dur, 3), 'crop': 'center', 'label': 'presenter'}],
           'broll': broll, 'captions': {'style': 'bold', 'max_words': 3, 'accent': lk['accent']}, 'loudness': -14}
    (docs / 'edl-9x16.json').write_text(json.dumps(edl, indent=1))
    print('== cut: presenter, their clips and cards, captions')
    subprocess.run([py(), str(HERE / 'edit' / 'edl.py'), str(docs / 'edl-9x16.json'), *(['--draft'] if draft else [])], check=True)
    cutf = vd / 'out' / (f'{base}_draft.mp4' if draft else f'{base}.mp4')
    # the on-screen words (top, clear of the captions) and the credit on every clip of theirs
    layers = []
    for b, t in zip(sb['beats'], timing):
        if b.get('on_screen') and b['layout'] != 'design':
            p = work / f'words-{b["n"]:02d}.png'; text_png(p, b['on_screen'], lk, box=True); layers.append((p, t['start'], t['end']))
    if any(x['label'].startswith('beat') and x['src'].startswith('../source') for x in broll):
        cp = work / 'credit.png'; credit_png(cp, sb['source'].get('owner') or 'the account', lk)
        for x in broll:
            if x['src'].startswith('../source'): layers.append((cp, x['at'], x['at'] + x['out'] - x['in']))
    if layers:
        tmp = cutf.with_name(cutf.stem + '.words.mp4'); args = ['ffmpeg', '-v', 'error', '-y', '-i', str(cutf)]
        fc, last = [], '0:v'
        for k, (p, a, z) in enumerate(layers):
            args += ['-loop', '1', '-i', str(p)]
            scale = f'[{k + 1}:v]scale={pp_w(draft)}:{pp_h(draft)}[l{k}];'
            fc.append(f"{scale}[{last}][l{k}]overlay=0:0:enable='between(t,{a:.3f},{z:.3f})':shortest=1[o{k}]"); last = f'o{k}'
        args += ['-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '0:a', '-c:v', 'libx264',
                 '-preset', 'ultrafast' if draft else 'medium', '-crf', '23' if draft else '18', '-pix_fmt', 'yuv420p',
                 '-c:a', 'copy', '-movflags', '+faststart', str(tmp)]
        subprocess.run(args, check=True); tmp.replace(cutf)
    caption = sb.get('caption', '')
    (vd / 'out' / 'caption.txt').write_text(caption + '\n', encoding='utf-8')
    (docs / 'timing.json').write_text(json.dumps({'mode': mode, 'presenter_s': dur, 'beats': timing, 'notes': notes}, indent=1))
    print(f'== beats found in the speech ({mode}):')
    for t in timing: print(f'  beat {t["n"]}: {t["start"]:.1f}-{t["end"]:.1f} s  {t["layout"]}')
    for x in notes: print('  note: ' + x)
    if mode == 'spread': print('  note: Whisper heard a different script than the lines (often Hinglish), so the beats are spread by length: watch the joins')
    if not draft:
        print('== final check'); subprocess.run([py(), str(HERE / 'edit' / 'final_check.py'), str(cutf)], check=False)
    print(f'\nReel: {cutf}\nCaption: {vd / "out" / "caption.txt"}  (credit included; the studio never posts it)')


def pp_w(draft): return W // 2 if draft else W
def pp_h(draft): return H // 2 if draft else H


def main():
    sys.stdout.reconfigure(line_buffering=True)   # our lines stay in order with the tools' own output
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ('sheet', 'preview', 'cut'): sys.exit(__doc__)
    vd = Path(a[1]).resolve()
    if not (vd / 'docs').exists(): vd = (STUDIO / a[1]).resolve()
    {'sheet': lambda: sheet(vd), 'preview': lambda: preview(vd), 'cut': lambda: cut(vd, '--draft' in a)}[a[0]]()


if __name__ == '__main__':
    main()
