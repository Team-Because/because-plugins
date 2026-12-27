#!/usr/bin/env python3
"""Media for an avatar-led reel (tools/avatar-reel.mjs runs these; skill: skills/avatar-reel).

  <python> tools/avatar-media.py sheet <video>      measure source/source.mp4 -> docs/source.json, a timed contact sheet
                                                    (source/sheet.jpg) and a strip of frames per claimed clip (source/beat-NN.jpg)
  <python> tools/avatar-media.py preview <video>    storyboard/clip-NN.mp4 + .jpg for every beat with a checked clip
  <python> tools/avatar-media.py raw <video>        heygen/raw-sheet.jpg: the render every 2 s, its first second and its last 2 s
  <python> tools/avatar-media.py cues <video>       docs/music-cues.json: the reel's length, the end of the hook, the start of the end card
  <python> tools/avatar-media.py cut <video> [--draft] [--music <file>]
        heygen/presenter.mp4 is the main track (its voice runs the whole reel). Each beat is found in the presenter's speech
        (Whisper word times matched to the script, so captions use the script's own spelling), the source clips and
        graphics cards cut in over it with tools/edit/edl.py, bold captions on top, then the on-screen words and the source
        credit. Layout "split": tools/avatar_split.py puts the clips above the presenter instead. Writes out/<client>-<slug>-9x16.mp4, out/caption.txt (with the credit), docs/timing.json, a frame sheet, and runs
        tools/edit/final_check.py. Nothing is posted anywhere.
<video> is clients/<client>/videos/<slug>. Brand look comes from the workspace: clients/<client>/avatar.json "look",
then clients/<client>/brand/brand.json, then plain defaults.
"""
import difflib, json, math, os, re, shutil, subprocess, sys, tempfile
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
            items = []
            for r, (a, e) in enumerate(b.get('ranges') or [b.get('range') or [0, min(dur, 6)]]):      # one row per moment
                e = min(e, dur)
                if e - a < 0.5: a, e = max(dur - 3, 0), dur    # starts past the end: show the last seconds, the labels say so
                for j in range(6):
                    tt = a + (e - a) * (j + 0.5) / 6; f = Path(tmp) / f'b{i:02d}{r}{j}.jpg'
                    if frame(src, tt, f, 300): items.append((f, f'{tt:.1f}s'))
            labelled_grid(items, vd / 'source' / f'beat-{i + 1:02d}.jpg', cols=6)
    print(f'source: {dur:.1f} s, {p["w"]}x{p["h"]}; sheet every {step:g} s')


def photo(vd):
    """A photo post as moving shots: one per beat that shows it, in turn a slow push in, a drift and a pull back. source/photo.img -> source.mp4 + docs/photo.json"""
    import cv2, numpy as np
    from PIL import Image, ImageOps
    try: im = ImageOps.exif_transpose(Image.open(vd / 'source' / 'photo.img')).convert('RGB')
    except Exception as e: sys.exit(f"the photo could not be opened ({e}): ask for it as a JPG or PNG")
    k = 1080 / min(im.size)
    if max(im.size) * k > 1920: k = max(1920 / max(im.size), 720 / min(im.size))
    w, h = (int(round(x * k / 2)) * 2 for x in im.size); a = cv2.cvtColor(np.asarray(im.resize((w, h), Image.LANCZOS)), cv2.COLOR_RGB2BGR)
    beats = [b for b in json.loads((vd / 'docs' / 'avatar-brief.json').read_text(encoding='utf-8'))['beats'] if b.get('use') == 'source-clip']
    secs = [round(max(3.0, len(re.sub(r'\[[^\]]*\]', '', b['avatar_says']).split()) / 2.6 * 1.4 + 1), 1) for b in beats] or [4.0]
    p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{w}x{h}', '-r', '30', '-i', '-',
                          '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
                          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', str(vd / 'source' / 'source.mp4')], stdin=subprocess.PIPE)
    out, t = [], 0.0
    for i, s in enumerate(secs):
        n = round(s * 30)
        for f in range(n):
            u = f / max(n - 1, 1); z, dx = [(1 + 0.1 * u, 0), (1.1, (u - 0.5) * 0.08), (1.1 - 0.1 * u, 0)][i % 3]
            m = np.float32([[z, 0, (1 - z) * w / 2 + dx * w], [0, z, (1 - z) * h / 2]])
            p.stdin.write(cv2.warpAffine(a, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).tobytes())
        out.append([round(t, 1), round(t + s, 1)]); t += s
    p.stdin.close()
    if p.wait(): sys.exit('the photo could not be turned into a moving shot')
    (vd / 'docs' / 'photo.json').write_text(json.dumps(out))
    print(f'photo: {im.width}x{im.height}, {len(out)} moving shot(s)')


def preview(vd):
    sb = json.loads((vd / 'docs' / 'storyboard.json').read_text(encoding='utf-8')); src = vd / 'source' / 'source.mp4'
    out = vd / 'storyboard'; out.mkdir(exist_ok=True)
    
    for b in sb['beats']:
        if not b.get('clip'): continue
        split = sb.get('layout') == 'split' and not b.get('wide'); w, h = (360, 320) if split else (360, 640)
        clips = b.get('clips') or [b['clip']]; n = f'{b["n"]:02d}'; y = b.get('crop_y', 0.5) if sb.get('layout') == 'split' else 0.5
        cover = f'scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}:(iw-ow)/2:(ih-oh)*{y}'
        args, fc = ['ffmpeg', '-v', 'error', '-y'], ''
        for k, (a, e) in enumerate(clips):
            args += ['-ss', f'{a:.3f}', '-t', f'{e - a:.3f}', '-i', str(src)]; fc += f'[{k}:v]setpts=PTS-STARTPTS,fps=30,{cover},setsar=1[p{k}];'
        fc += ''.join(f'[p{k}]' for k in range(len(clips))) + f'concat=n={len(clips)}:v=1[v]'
        subprocess.run([*args, '-filter_complex', fc, '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
                        '-movflags', '+faststart', str(out / f'clip-{n}.mp4')], check=True)
        a, e = clips[0]
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a + min(0.3, (e - a) / 2):.3f}', '-i', str(src), '-frames:v', '1',
                        '-vf', cover, str(out / f'clip-{n}.jpg')], check=False)


def raw_sheet(src, out, times):
    with tempfile.TemporaryDirectory() as tmp:
        items = []
        for k, t in enumerate(times):
            f = Path(tmp) / f'r{k:03d}.jpg'
            if frame(src, t, f): items.append((f, f'{t:.1f}s'))
        labelled_grid(items, out)


def raw(vd):
    src = vd / 'heygen' / 'presenter.mp4'; d = ffprobe(src)['duration']
    times = sorted({round(t, 1) for t in [0, 0.5, 1, *[2.0 * k for k in range(1, int(d // 2) + 1)], d * 0.25, d * 0.5, d * 0.75, d - 2, d - 1.5, d - 1, d - 0.5, d - 0.1] if 0 <= t < d})
    raw_sheet(src, vd / 'heygen' / 'raw-sheet.jpg', times[:64])
    print(f'raw render: {d:.1f} s, {len(times[:64])} frames in {vd / "heygen" / "raw-sheet.jpg"}')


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
            'accent': s.get('accent') or '#FFD43B', 'font': str(fonts[0]) if fonts else str(HERE / 'edit' / 'fonts' / 'Inter.ttf'),
            'split_shift': s.get('split_shift'), 'caption_y': s.get('caption_y'), 'music_under': s.get('music_under')}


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


def latin(text):
    return not re.search(r'[^\u0000-\u024F\u1E00-\u20CF\u2100-\u22FF]', str(text or ''))


def text_png(path, text, lk, y=0.12, size=64, box=False):
    if not latin(text): return shaped(path, text, lk, 'bold', size, top=int(H * y))
    from PIL import Image, ImageDraw
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font_at(lk['font'], size)
    lines = wrap(d, text, f, W * 0.84); lh = int(size * 1.18); top = int(H * y)
    for k, l in enumerate(lines):
        tw = d.textlength(l, font=f); x = (W - tw) / 2; yy = top + k * lh
        if box: d.rounded_rectangle([x - 22, yy - 10, x + tw + 22, yy + lh + 2], 14, fill=(0, 0, 0, 150))
        d.text((x, yy), l, font=f, fill=lk['fg'], stroke_width=0 if box else max(2, size // 14), stroke_fill='black')
    im.save(path)


def shaped(path, text, lk, style, size, **kw):
    """Hindi and Gujarati, drawn by the studio's Chromium: Pillow cannot join their letters on every computer."""
    sys.path.insert(0, str(HERE)); import avatar_split
    avatar_split.text_pngs([{'out': str(path), 'text': text, 'w': W, 'h': H, 'size': size, 'style': style, 'color': lk['fg'], 'bg': lk['bg'], **kw}], lk['font'], Path(path).parent)


def logo_png(path, logo):
    """The page's real logo on white, in the upper half, clear of Instagram's buttons."""
    from PIL import Image
    if str(logo).lower().endswith('.svg'): sys.exit('the end card needs the logo as a PNG or JPG: export the SVG once and set logo= to that file')
    im = Image.new('RGB', (W, H), 'white'); lg = Image.open(logo).convert('RGBA')
    k = min(700 / lg.width, 700 / lg.height); lg = lg.resize((max(1, int(lg.width * k)), max(1, int(lg.height * k))))
    im.paste(lg, ((W - lg.width) // 2, 760 - lg.height // 2), lg); im.save(path)


def end_png(path, sb, lk):
    """The same end card on every reel: the real logo when there is one, else an empty card for the editor's logo; a news page adds its handle."""
    from PIL import Image, ImageDraw
    if sb.get('logo'): logo_png(path, STUDIO / sb['logo']['file'])
    else: Image.new('RGB', (W, H), '#F6F1E7').save(path)
    if not sb.get('news') or not sb.get('page'): return
    im = Image.open(path).convert('RGB'); d = ImageDraw.Draw(im); f = font_at(lk['font'], 54, 700); t = '@' + sb['page']
    d.text(((W - d.textlength(t, font=f)) / 2, 1180), t, font=f, fill='#1B1B1A'); im.save(path)


def card_png(path, text, lk):
    if not latin(text): return shaped(path, text, lk, 'card', 96)
    from PIL import Image, ImageDraw
    im = Image.new('RGB', (W, H), lk['bg']); d = ImageDraw.Draw(im); f = font_at(lk['font'], 96)
    lines = wrap(d, text, f, W * 0.8); lh = 112; top = int(H * 0.36 - len(lines) * lh / 2)
    for k, l in enumerate(lines):
        d.text(((W - d.textlength(l, font=f)) / 2, top + k * lh), l, font=f, fill=lk['fg'])
    im.save(path)


def credit_png(path, owner, lk, at=None, kind='video'):
    from PIL import Image, ImageDraw
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); f = font_at(lk['font'], 34, 600)
    t = f'{"Photo" if kind == "image" else "Video"}: @{owner}'; tw = d.textlength(t, font=f); x, y = at or (48, int(H * 0.9))
    d.rounded_rectangle([x - 14, y - 8, x + tw + 14, y + 46], 12, fill=(0, 0, 0, 140)); d.text((x, y), t, font=f, fill='white')
    im.save(path)


def py():
    return sys.executable


def spoken_span(src, dur):
    """No word times: where the speech starts and ends. The script is then spread between them by length."""
    e = subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-i', str(src), '-vn', '-af', 'silencedetect=n=-38dB:d=0.12', '-f', 'null', '-'], capture_output=True, text=True).stderr
    s = [float(x) for x in re.findall(r'silence_start: (-?[\d.]+)', e)]; z = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', e)]
    a = z[0] if s and z and s[0] < 0.05 else 0.0; b = s[-1] if s and (len(z) < len(s) or z[-1] > dur - 0.05) and s[-1] > a else dur
    print('== no word times came with the voice: the lines are spread over the speech by length')
    return [{'w': '', 'start': a, 'end': a}, {'w': '', 'start': b, 'end': b}]


def timed(vd):
    """The storyboard, the presenter and where each beat and word sits in the speech (transcribed once)."""
    docs = vd / 'docs'; sb = json.loads((docs / 'storyboard.json').read_text(encoding='utf-8'))
    pres = vd / 'heygen' / 'presenter.mp4'; pp = ffprobe(pres); dur = pp['duration']
    if not pp['audio']: sys.exit('the presenter video has no sound: download HeyGen\'s finished video again')
    tdir = vd / 'heygen' / 'presenter_transcript'; raw = tdir / 'transcript.whisper.json'; made = docs / 'voice-words.json'
    voice = (sb.get('voice') or {}).get('audio') or {}; known = json.loads(made.read_text(encoding='utf-8')) if made.exists() else {}
    if known.get('sha') and known.get('sha') == voice.get('sha'): heard = known['words']      # the voice maker's own word times
    elif raw.exists(): heard = json.loads(raw.read_text(encoding='utf-8'))['words']
    elif os.environ.get('CLAUDE_CODE_REMOTE') == 'true': heard = spoken_span(pres, dur)       # Whisper's model cannot be downloaded there
    else:
        print('== the presenter\'s word times (Whisper, on this computer)')
        subprocess.run([py(), str(HERE / 'edit' / 'transcribe.py'), str(pres), '--out', str(tdir)], check=True)
        shutil.move(str(tdir / 'transcript.json'), str(raw))
        heard = json.loads(raw.read_text(encoding='utf-8'))['words']
    tdir.mkdir(parents=True, exist_ok=True)
    lines = [b['says'] for b in sb['beats']]
    return (sb, pres, dur, *align(lines, heard, dur))


def by_beat(beats, words):
    per, k = [], 0
    for b in beats:
        n = len(b['says'].split()); per.append(words[k:k + n]); k += n
    return per


def cues(vd):
    sb, pres, dur, spans, words, _ = timed(vd); last = sb['beats'][-1]
    if sb.get('layout') == 'split':
        sys.path.insert(0, str(HERE)); import avatar_split
        p = avatar_split.plan(sb['beats'], spans, by_beat(sb['beats'], words), dur, sb.get('blank_end')); segs = p['segs']
        out = {'end': p['end'], 'hook_end': segs[0][1], 'card_at': segs[-1][0] if segs[-1][2] == 'card' else None}
    else: out = {'end': round(dur, 3), 'hook_end': spans[0][1], 'card_at': spans[-1][0] if last['layout'] == 'design' else None}
    (vd / 'docs' / 'music-cues.json').write_text(json.dumps(out))


def cut(vd, draft, music=None):
    docs = vd / 'docs'; sb, pres, dur, spans, words, mode = timed(vd); tdir = vd / 'heygen' / 'presenter_transcript'
    lk = look(vd, sb['client']); work = vd / 'docs' / 'cut-work'; work.mkdir(exist_ok=True)
    src = vd / 'source' / 'source.mp4'; sp = ffprobe(src) if src.exists() else None
    if sb.get('layout') == 'split': return cut_split(vd, sb, pres, dur, spans, words, mode, lk, work, src, draft, music)
    words = respell(sb['beats'], spans, words)
    (tdir / 'transcript.json').write_text(json.dumps({'source': 'script + whisper times', 'engine': 'aligned', 'duration': dur, 'words': words}, indent=1), encoding='utf-8')
    broll, notes, timing = [], [], []
    for b, (s, e) in zip(sb['beats'], spans):
        L = round(e - s, 3); n = f'{b["n"]:02d}'; timing.append({'n': b['n'], 'start': s, 'end': e, 'layout': b['layout']})
        if L <= 0.05: continue
        if b['layout'] == 'source-clip' and b.get('clip') and sp:
            vertical, t = sp['h'] >= sp['w'], 0.0
            for a, z in b.get('clips') or [b['clip']]:
                d = min(z - a, L - t)
                if d <= 0.05: break
                broll.append({'src': f'../source/source.mp4', 'at': round(s + t, 3), 'in': a, 'out': round(a + d, 3), 'crop': 'center' if vertical else 'blur', 'label': f'beat {n}'}); t += d
            if t < L - 0.05: notes.append(f'beat {b["n"]}: the clip is {t:.1f} s, the line is {L:.1f} s, so the presenter shows for the last {L - t:.1f} s')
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
    shaped_caps = not all(latin(w['w']) for w in words)          # the editor's caption font has no Hindi or Gujarati letters
    if shaped_caps: del edl['captions']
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
        cp = work / 'credit.png'; credit_png(cp, sb['source'].get('owner') or 'the account', lk, kind=sb['source'].get('kind'))
        for x in broll:
            if x['src'].startswith('../source'): layers.append((cp, x['at'], x['at'] + x['out'] - x['in']))
    if shaped_caps: burn_shaped(cutf, words, dur, lk, work, draft)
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
    sys.path.insert(0, str(HERE)); import avatar_split                 # the same sound mix as split screen, on the finished picture
    wav, tmp = work / 'mix.wav', cutf.with_name(cutf.stem + '.sound.mp4'); info = avatar_split.mix(pres, music, ffprobe(cutf)['duration'], wav, **avatar_split.level(lk))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(cutf), '-i', str(wav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                    '-movflags', '+faststart', str(tmp)], check=True); tmp.replace(cutf)
    finish(vd, sb, cutf, base, mode, dur, timing, notes, draft, {'sound': info})


def respell(beats, spans, words):
    """A beat with written captions shows those words, spread over the time its line is spoken."""
    out, k = [], 0
    for b, (s, e) in zip(beats, spans):
        n = len(b['says'].split()); ws = words[k:k + n]; k += n
        ph = [(w, k2 == len(c.split()) - 1) for c in b.get('captions') or [] for k2, w in enumerate(c.split())]
        if not ph or not ws: out += ws; continue
        a, z = ws[0]['start'], ws[-1]['end']; tot = sum(len(w) + 1 for w, _ in ph); t = a
        for w, stop in ph:
            d = (z - a) * (len(w) + 1) / tot; out.append({'w': w, 'start': round(t, 3), 'end': round(t + d, 3), 'stop': stop}); t += d
    return out


def burn_shaped(cutf, words, dur, lk, work, draft):
    """Full-screen captions in Hindi or Gujarati: the written phrases, else three words at a time, white with a black outline."""
    import avatar_split
    groups, cur = [], []
    for w in words:
        if cur and (cur[-1].get('stop') or (len(cur) >= 3 and 'stop' not in w) or re.search(r'[.,!?;:\u0964\u2026]$', cur[-1]['w']) or w['start'] - cur[-1]['end'] > 0.4): groups.append(cur); cur = []
        cur.append(w)
    if cur: groups.append(cur)
    caps = [[g[0]['start'], g[-1]['end'], ' '.join(w['w'] for w in g)] for g in groups]
    for i in range(len(caps) - 1):
        if caps[i + 1][0] - caps[i][1] < 0.3: caps[i][1] = caps[i + 1][0]
    track = avatar_split.caption_track(caps, dur, work, lk['font'], 'bold', 84)
    tmp = cutf.with_name(cutf.stem + '.caps.mp4'); y = int(pp_h(draft) * 0.62)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(cutf), '-f', 'concat', '-safe', '0', '-i', str(track), '-filter_complex',
                    f'[1:v]fps=30,format=rgba,scale={pp_w(draft)}:-1[c];[0:v][c]overlay=0:{y}:eof_action=pass[v]', '-map', '[v]', '-map', '0:a', '-c:v', 'libx264',
                    '-preset', 'ultrafast' if draft else 'medium', '-crf', '23' if draft else '18', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', str(tmp)], check=True)
    tmp.replace(cutf)


def cut_split(vd, sb, pres, dur, spans, words, mode, lk, work, src, draft, music):
    sys.path.insert(0, str(HERE)); import avatar_split as S
    per = by_beat(sb['beats'], words)
    p = S.plan(sb['beats'], spans, per, dur, sb.get('blank_end')); caps = S.captions(sb['beats'], spans, per, p)
    credit = work / 'credit-top.png'; credit_png(credit, sb['source'].get('owner') or 'the account', lk, at=(89, 184), kind=sb['source'].get('kind'))
    cards, last = {}, sb['beats'][-1]['n']
    if p['segs'][-1][3] == 0:
        cards[0] = work / 'card-end.png'; end_png(cards[0], sb, lk)
    for b in sb['beats']:
        if b['layout'] != 'design': continue
        f = cards[b['n']] = work / f'card-{b["n"]:02d}.png'
        if sb.get('logo') and b['n'] == last: logo_png(f, STUDIO / sb['logo']['file'])
        else: card_png(f, b.get('on_screen') or sb.get('angle') or '', lk)
    base = f'{sb["client"]}-{sb["slug"]}-9x16'; cutf = vd / 'out' / (f'{base}_draft.mp4' if draft else f'{base}.mp4'); cutf.parent.mkdir(exist_ok=True)
    print('== cut: split screen, one continuous presenter track, captions, sound')
    shift, why, info = S.render(pres, src, p, caps, cards, credit, lk, work, cutf, music, draft)
    print(f'   presenter moved down {shift} px in split screen ({why})')
    timing = [{'n': b['n'], 'start': s, 'end': e, 'layout': b['layout']} for b, (s, e) in zip(sb['beats'], spans)]
    finish(vd, sb, cutf, base, mode, dur, timing, p['notes'], draft, {'layout': 'split', 'segments': p['segs'], 'shots': p['shots'], 'wide': p['wide'], 'captions': caps, 'shift': shift, 'sound': info})


def finish(vd, sb, cutf, base, mode, dur, timing, notes, draft, extra=None):
    docs = vd / 'docs'; caption = sb.get('caption', '')
    (vd / 'out' / 'caption.txt').write_text(caption + '\n', encoding='utf-8')
    audio = (sb.get('voice') or {}).get('audio')
    if audio:                                                        # the approved voice against the finished reel
        sys.path.insert(0, str(HERE)); import avatar_split
        off = avatar_split.drift(STUDIO / audio['file'], cutf)
        if off:
            ok = max(map(abs, off)) <= 0.08
            print(f'== voice in the reel against the approved file: {off[0]:+.2f} s near the start, {off[1]:+.2f} s near the end{"" if ok else "  CHECK THE LIPS"}')
            if not ok: notes = [*notes, f'the reel\'s voice sits {off[0]:+.2f} s to {off[1]:+.2f} s from the approved file: watch the lips']
            extra = {**(extra or {}), 'voice_offset_s': off}
    (docs / 'timing.json').write_text(json.dumps({'mode': mode, 'presenter_s': dur, 'beats': timing, 'notes': notes, **(extra or {})}, indent=1))
    snd = (extra or {}).get('sound') or {}
    if snd.get('clear_db') is not None:
        print(f'== music: {snd["under_db"]:.0f} dB under the voice; in the quietest spoken moments the voice is still {snd["clear_db"]:.0f} dB above it')
    if snd.get('music_repeats_s'): print('   the track died away early, so %.1f-%.1f s of it plays twice and its ending lands at the end of the reel' % tuple(snd['music_repeats_s']))
    if snd.get('music_ends_at'): print(f'  note: the music fades out by {snd["music_ends_at"]:.0f} s, before the reel ends: listen to the end; music <video> new makes another track')
    print(f'== beats found in the speech ({mode}):')
    for t in timing: print(f'  beat {t["n"]}: {t["start"]:.1f}-{t["end"]:.1f} s  {t["layout"]}')
    for x in notes: print('  note: ' + x)
    if mode == 'spread': print('  note: the word times do not match the lines (often Hinglish), so the beats are spread by length: watch the joins')
    end = ffprobe(cutf)['duration']; step = max(1.0, math.ceil(end / 48 * 2) / 2); sheetf = vd / 'out' / f'{cutf.stem}-sheet.jpg'
    raw_sheet(cutf, sheetf, [k * step + 0.25 for k in range(int(end / step) + 1) if k * step + 0.25 < end])
    if not draft:
        print('== final check'); subprocess.run([py(), str(HERE / 'edit' / 'final_check.py'), str(cutf)], check=False)
    print(f'\nReel: {cutf}\nFrames: {sheetf}\nCaption: {vd / "out" / "caption.txt"}  (credit included; the studio never posts it)')
    print('Before posting: switch on the platform\'s own AI label.' + (' This page keeps AI text off the video and the caption, so that switch is the only thing that tells viewers.' if sb.get('ai_text') == 'off' else ''))


def pp_w(draft): return W // 2 if draft else W
def pp_h(draft): return H // 2 if draft else H


def main():
    sys.stdout.reconfigure(line_buffering=True)   # our lines stay in order with the tools' own output
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ('sheet', 'photo', 'preview', 'raw', 'cues', 'cut'): sys.exit(__doc__)
    vd = Path(a[1]).resolve()
    if not (vd / 'docs').exists(): vd = (STUDIO / a[1]).resolve()
    {'sheet': lambda: sheet(vd), 'photo': lambda: photo(vd), 'preview': lambda: preview(vd), 'raw': lambda: raw(vd), 'cues': lambda: cues(vd),
     'cut': lambda: cut(vd, '--draft' in a, a[a.index('--music') + 1] if '--music' in a else None)}[a[0]]()


if __name__ == '__main__':
    main()
