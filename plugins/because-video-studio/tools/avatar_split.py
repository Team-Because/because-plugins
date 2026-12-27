"""Split screen for an avatar-led news reel (tools/avatar-media.py cut uses this when the storyboard's layout is "split";
rules: skills/avatar-reel/references/split-screen.md).

The presenter is one continuous track that is never cut, so the lips stay in sync: it slides down while a clip slides in
over the top half (1080x960), and slides back up for the full-screen lines. Clips dissolve into each other, captions sit on
the join (or under the mic when the presenter is full screen) and never show during a slide, and the end card starts on
the word "follow" while the voice finishes underneath.

plan() is pure (no files), so tests/avatar-reel.test.mjs checks the timing without rendering anything.
"""
import json, re, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
W, H, TOP, FPS = 1080, 1920, 960, 30
SLIDE, DISSOLVE, TAIL = 0.4, 0.2, 1.5
BLANK = 1.8          # the empty end card, when the editor adds the logo
SHIFT, CAPTION_Y = 460, 1480           # presenter down by, caption centre when full screen (px on 1080x1920)
MIN_FULL = 1.2                         # a full-screen gap shorter than two slides and a breath is not worth sliding for
STRIP = 200                            # height of a caption picture
FOLLOW = re.compile(r'^(follow|फ़ॉलो|फॉलो|फ़ॉलो|ફોલો|ફૉલો)', re.I)


def plan(beats, spans, words, dur, blank_end=False):
    """beats: storyboard beats. spans: [(start, end)] in the speech. words: per beat [{w,start,end}]. ->
    {end, segs:[[start,end,'full'|'split'|'wide'|'card',beat]], shots:[{at,dur,in,out,crop_y,beat}], wide:[the same, for clips that fill
    the screen while the presenter is only heard], notes}"""
    segs, split, wide, notes = [], [], [], []

    def add(a, z, state, n):
        if z - a <= 0.01: return
        if segs and segs[-1][2] == state and state != 'card': segs[-1][1] = z
        else: segs.append([a, z, state, n])

    for i, (b, (s, e)) in enumerate(zip(beats, spans)):
        n = b['n']
        if e - s <= 0.05: continue
        if b['layout'] == 'source-clip' and b.get('clips'):
            t = s; state = 'wide' if b.get('wide') else 'split'; shots = wide if b.get('wide') else split
            for a, z in b['clips']:
                d = min(z - a, e - t)
                if d <= 0.05: break
                if d < 0.4 and shots and shots[-1]['beat'] == n:      # a flash of a clip: the shot before holds instead
                    shots[-1]['dur'] = round(shots[-1]['dur'] + d, 3); t += d; break
                shots.append({'at': round(t, 3), 'dur': round(d, 3), 'in': a, 'out': z, 'crop_y': b.get('crop_y', 0.5), 'beat': n}); t += d
            left = e - t
            if left >= MIN_FULL:
                notes.append(f'beat {n}: the clips are {t - s:.1f} s, the line is {e - s:.1f} s, so the presenter is full screen for the last {left:.1f} s')
                add(s, t, state, n); add(t, e, 'full', n)
            else:
                if left > 0.05:
                    shots[-1]['dur'] = round(shots[-1]['dur'] + left, 3)
                    if left > 0.25: notes.append(f'beat {n}: the clips are {left:.1f} s short, so the last one holds its final frame')
                add(s, e, state, n)
        elif b['layout'] == 'design':
            hit = next((w['start'] for w in words[i] if FOLLOW.match(re.sub(r'^\W+', '', w['w']))), None) if i == len(beats) - 1 else None
            at = min(max(hit, s), e) if hit is not None else s
            if at - s > 0.01:
                last = split[-1] if split and segs and segs[-1][2] == 'split' else None
                if last and last['in'] + last['dur'] + (at - s) <= last['out'] + 0.3:      # the shot before has enough left
                    last['dur'] = round(last['dur'] + at - s, 3); add(s, at, 'split', n)
                else: add(s, at, 'full', n)
            add(at, e, 'card', n)
        else: add(s, e, 'full', n)
    end = dur
    if segs and segs[-1][2] == 'card':
        spoken = [w['end'] for ws in words for w in ws]
        end = max(dur, (max(spoken) if spoken else dur) + TAIL)
        segs[-1][1] = end
    elif segs:
        segs[-1][1] = dur
        if blank_end: end = round(dur + BLANK, 3); segs.append([dur, end, 'card', 0])      # beat 0: an empty card, the editor's logo goes here
    for a, z, st, n in segs[1:-1]:
        if st == 'full' and z - a < 2: notes.append(f'beat {n}: full screen for only {z - a:.1f} s, slides included; 2 to 3 s reads better')
    return {'end': round(end, 3), 'segs': [[round(a, 3), round(z, 3), st, n] for a, z, st, n in segs], 'shots': split, 'wide': wide, 'notes': notes}


def slides(segs):
    """[(start, +1 into split | -1 out)]. Next to a card the move is hidden under it."""
    out, on = [], False
    for i, (a, z, st, _) in enumerate(segs):
        if st == 'card': continue
        want = st == 'split'
        if want != on:
            hidden = i > 0 and segs[i - 1][2] in ('card', 'wide')
            out.append((round(a - SLIDE - 0.05, 3) if hidden else -SLIDE if i == 0 else a, 1 if want else -1)); on = want
    return out


def curve(moves):
    """The slide position over time as an ffmpeg expression: 0 full screen, 1 split, eased."""
    if not moves: return '0'
    k = '(' + ''.join(f"{'+' if d > 0 else '-'}clip((t-({a}))/{SLIDE},0,1)" for a, d in moves) + ')'
    return f'({k}*{k}*(3-2*{k}))'


def captions(beats, spans, words, p):
    """[(start, end, text)]: the beat's phrases over its spoken words, never during a slide, under a card, or under 0.6 s."""
    blocked = [(a, a + SLIDE) for a, _ in slides(p['segs'])] + [(a, z) for a, z, st, _ in p['segs'] if st == 'card']
    out = []
    for i, (b, (s, e)) in enumerate(zip(beats, spans)):
        ph, ws = b.get('captions') or [], words[i]
        if b['layout'] == 'design' and not b.get('captions'): continue
        if not ph or not ws: continue
        lo, hi = max(ws[0]['start'], s), e
        for a, z in sorted(blocked):
            if a - 0.01 <= lo < z: lo = z
            if lo < a < hi: hi = a
        if hi - lo < 0.3: continue
        same = [re.sub(r'\W', '', w['w']).lower() for w in ws] == [re.sub(r'\W', '', x).lower() for x in ' '.join(ph).split()]
        t, k, tot = lo, 0, sum(len(x) + 4 for x in ph)
        rows = []
        for x in ph:
            if same:
                n = len(x.split()); a, z = ws[k]['start'], ws[k + n - 1]['end']; k += n        # the script's own words: real times
            else: a, z = t, t + (hi - lo) * (len(x) + 4) / tot; t = z
            if a < hi - 0.05: rows.append([a, z, x])                  # words spoken under the end card have no caption
        room = min(0.6, (hi - lo) / len(rows))
        for j, r in enumerate(rows):
            r[0] = max(r[0], rows[j - 1][1] if j else lo)
            r[1] = min(max(r[1], r[0] + room), hi - room * (len(rows) - 1 - j)); r[0] = min(r[0], r[1] - room)
        for j in range(len(rows) - 1):
            if rows[j + 1][0] - rows[j][1] < 0.3: rows[j][1] = rows[j + 1][0]
        if hi - rows[-1][1] < 0.3: rows[-1][1] = hi
        out += [(round(a, 3), round(z, 3), x) for a, z, x in rows if z - a > 0.05]
    return out


# ---------------------------------------------------------------- pictures and sound
def text_pngs(jobs, font, work):
    """Draw words with the studio's Chromium (tools/text-png.mjs)."""
    f = Path(work) / 'text-jobs.json'; f.write_text(json.dumps({'font': font, 'jobs': jobs}), encoding='utf-8')
    subprocess.run(['node', str(HERE / 'text-png.mjs'), str(f)], check=True)


def caption_track(caps, end, work, font, style, size, accent=None):
    """The captions as one picture list for ffmpeg's concat reader, blank between them."""
    jobs = [{'out': str(work / 'cap-blank.png'), 'text': '', 'w': W, 'h': STRIP, 'size': size, 'style': 'bold'}]
    jobs += [{'out': str(work / f'cap-{i:03d}.png'), 'text': x, 'w': W, 'h': STRIP, 'size': size, 'style': style} for i, (_, _, x) in enumerate(caps)]
    text_pngs(jobs, font, work)
    out, t = ['ffconcat version 1.0'], 0.0

    def add(name, d):
        if d > 0.001: out.extend([f"file '{name}'", f'duration {d:.3f}'])
    for i, (a, z, _) in enumerate(caps): add('cap-blank.png', a - t); add(f'cap-{i:03d}.png', z - max(a, t)); t = z
    add('cap-blank.png', max(end - t, 0.1)); out.append("file 'cap-blank.png'")
    f = work / 'captions.ffconcat'; f.write_text('\n'.join(out), encoding='utf-8')
    return f


def lufs(src, *extra):
    e = subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-nostats', '-i', str(src), '-vn', *extra, '-af', 'ebur128', '-f', 'null', '-'],
                       capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
    m = re.findall(r'I:\s+(-?[\d.]+) LUFS', e)
    return float(m[-1]) if m and float(m[-1]) > -69 else None


def clear_by(voice, music, end):
    """How far the voice sits above the music where speech is understood (300-4000 Hz), in dB, in the hardest 5% of the
    spoken moments. Both at their own level."""
    import numpy as np

    def level(src, *pre):
        raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', *pre, '-i', str(src), '-t', f'{end:.3f}', '-vn', '-af', 'highpass=f=300,lowpass=f=4000',
                              '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True).stdout
        x = np.frombuffer(raw, dtype=np.float32); n = len(x) // 6400                          # 0.4 s windows
        return 10 * np.log10((x[:n * 6400].reshape(n, 6400) ** 2).mean(1) + 1e-10)
    v, m = level(voice), level(music, '-stream_loop', '-1'); n = min(len(v), len(m)); v, m = v[:n], m[:n]
    if not n: return None
    return float(np.percentile((v - m)[v > np.percentile(v, 95) - 15], 5))


def pcm(src):
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(src), '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2)


def last_heard(x):
    """When the music itself is over: the last half second within 10 dB of its usual level, in seconds."""
    import numpy as np
    n = len(x) // 24000
    if not n: return 0.0
    v = 10 * np.log10((x[:n * 24000] ** 2).reshape(n, -1).mean(1) + 1e-10)
    return float((np.nonzero(v > np.median(v) - 10)[0][-1] + 1) / 2)


def fit_music(music, end, out):
    """Generated tracks tend to die away seconds before the length asked for. Then a passage from the middle plays twice, joined
    where the music matches itself best, so the track's own ending lands under the end card. Returns (file, info)."""
    import numpy as np
    x = pcm(music); heard = last_heard(x); need = end - heard
    if need <= 0.3: return music, {}
    if heard < 8 or need > heard * 0.55: return music, ({'music_ends_at': heard} if len(x) / 48000 >= end - 0.5 else {})
    m = x.mean(1); hop, win = 960, 4096                                                       # 20 ms steps
    f = np.fft.rfftfreq(win, 1 / 48000); edges = np.geomspace(60, 8000, 49)
    idx = [np.nonzero((f >= lo) & (f < hi))[0] for lo, hi in zip(edges, edges[1:])]; idx = [i for i in idx if len(i)]
    S = np.array([[np.log(p[i].mean() + 1e-9) for i in idx] for p in
                  (np.abs(np.fft.rfft(m[k:k + win] * np.hanning(win))) ** 2 for k in range(0, len(m) - win, hop))])
    S = S - S.mean(0); r = 40; lo_p = int(2 / 0.02); best = None                                # compared over 0.8 s each side
    for L in range(int(np.ceil(need / 0.02)), int(min(need + 2.5, heard * 0.6) / 0.02)):
        d = ((S[L:] - S[:-L]) ** 2).mean(1); c = np.concatenate([[0], np.cumsum(d)])
        for p in range(max(lo_p, r), int((heard - 1.5) / 0.02) - L - r, 5):
            cost = (c[p + r] - c[p - r]) / (2 * r) * (1 + 0.15 * (L * 0.02 - need))           # a shorter repeat keeps the final chord in
            if best is None or cost < best[0]: best = (cost, p, L)
    if best is None: return music, {'music_ends_at': heard}
    _, p, L = best; p, q, w = p * hop, (p + L) * hop, 4800                                      # then to the sample, within 20 ms
    u = m[q - w:q + w]; k = max(range(-960, 961, 4), key=lambda k: float(np.dot(u, m[p + k - w:p + k + w]))); p += k
    n = 2880; g = np.sin(np.linspace(0, np.pi / 2, n, dtype=np.float32))[:, None]               # 60 ms crossfade
    y = np.concatenate([x[:q], x[q:q + n] * g[::-1] + x[p:p + n] * g, x[p + n:]])[:int(end * 48000)]
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', str(out)],
                   input=y.astype(np.float32).tobytes(), check=True)
    return out, {'music_repeats_s': [round(p / 48000, 2), round(q / 48000, 2)]}


def level(lk):
    """The page's own music level (settings <client> music_under=12), else the quiet default. Louder music may come closer to the quiet words."""
    u = (lk or {}).get('music_under')
    return {} if not u else {'under': float(u), 'clear': min(12.0, max(float(u) - 6, 4.0))}


def mix(voice, music, end, out, target=-14, under=20, clear=12):
    """The presenter's sound, music `under` dB below it (lower when it would crowd the quieter words), then one gain and a
    limiter to `target` LUFS. Returns {under_db, clear_db},
    music_repeats_s when a passage was repeated to reach the end, music_ends_at when the track is over early anyway."""
    v = lufs(voice)
    if v is None: raise SystemExit('the presenter video is silent')
    fmt = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'
    info = {}; raw = Path(out).with_suffix('.raw.wav'); args = ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(voice)]
    fc = f'[0:a]{fmt},apad,atrim=0:{end:.3f}[v]'
    if music:
        if lufs(music) is None: raise SystemExit('the music file is silent')
        music, fitted = fit_music(music, end, Path(out).with_suffix('.music.wav')); m = lufs(music)
        c = clear_by(voice, music, end)
        if c is not None:
            under = min(max(under, under + clear - (c - (v - under - m))), under + 10); c -= v - under - m
        info = {**fitted, 'under_db': round(under, 1), 'clear_db': None if c is None else round(c, 1)}
        d = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(music)], capture_output=True, text=True).stdout.strip()
        if float(d or 0) < end - 0.5: args += ['-stream_loop', '-1']                          # a short supplied file repeats; a made-to-length one ends
        args += ['-i', str(music)]
        fc += (f';[1:a]{fmt},apad,atrim=0:{end:.3f},volume={v - under - m:.2f}dB,afade=t=in:d=0.4,afade=t=out:st={max(end - 0.7, 0):.3f}:d=0.7[m];'
               '[v][m]amix=inputs=2:normalize=0:duration=first[a]')
    subprocess.run([*args, '-filter_complex', fc, '-map', '[a]' if music else '[v]', '-c:a', 'pcm_f32le', str(raw)], check=True)
    gain = target - lufs(raw)
    for _ in range(3):                                               # the limiter takes a little back, so measure and correct
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(raw), '-af',
                        f'volume={gain:.2f}dB,alimiter=limit=0.82:attack=3:release=60:level=disabled', '-ar', '48000', '-c:a', 'pcm_s16le', str(out)], check=True)
        short = target - lufs(out)
        if abs(short) <= 0.3: break
        gain += short
    raw.unlink()
    return info


def shift_for(pres, dur, setting):
    """How far down the presenter moves so the face sits in the lower half: the page's setting, else the measured face."""
    if setting: return int(setting), 'page setting'
    try:
        import sys
        sys.path.insert(0, str(HERE / 'edit'))
        from edl import face_center
        f = face_center(str(pres), 0, dur)
        if f: return int(min(max(1400 - f[1] * H, 0), TOP) // 2 * 2), 'face found'
    except Exception as e: print(f'  note: the face could not be measured ({e})')
    return SHIFT, 'default'


# Every file says which colour standard it is in. Unsaid, one ffmpeg version guesses differently from the next and the clip half shifts in colour.
BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
AS709 = 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv'


def top_track(src, shots, moves, end, work, credit, h=TOP):
    """Every clip in the top half (h=H: over the whole screen), 0.2 s dissolves between touching clips, the credit on each."""
    args = ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color=black:s={W}x{h}:r={FPS}:d={end:.3f},{AS709}']
    fc, last = [], '0:v'
    outs = [a for a, d in moves if d < 0]
    for i, s in enumerate(shots, 1):
        z = s['at'] + s['dur']
        joined = i > 1 and abs(shots[i - 2]['at'] + shots[i - 2]['dur'] - s['at']) < 0.02
        follows = i < len(shots) and abs(shots[i]['at'] - z) < 0.02
        d = s['dur'] + (DISSOLVE if follows else SLIDE + 0.1 if any(abs(a - z) < 0.02 for a in outs) else DISSOLVE)
        args += ['-ss', f"{s['in']:.3f}", '-t', f"{s['out'] - s['in']:.3f}", '-i', str(src)]      # only the approved seconds are ever read
        fade = f',fade=t=in:st=0:d={DISSOLVE}:alpha=1' if joined else ''
        fc.append(f"[{i}:v]setpts=PTS-STARTPTS,fps={FPS},scale={W}:{h}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop={W}:{h}:(iw-ow)/2:(ih-oh)*{s['crop_y']},setsar=1,{AS709},"
                  f"tpad=stop_mode=clone:stop_duration={d:.3f},trim=duration={d:.3f},format=yuva420p{fade},setpts=PTS+{s['at']}/TB[s{i}]")
        fc.append(f'[{last}][s{i}]overlay=eof_action=pass[o{i}]'); last = f'o{i}'
    args += ['-loop', '1', '-i', str(credit)]
    fc.append(f'[{last}][{len(shots) + 1}:v]overlay=0:0:shortest=1[v]')
    out = work / ('top.mp4' if h == TOP else 'wide.mp4')
    subprocess.run([*args, '-filter_complex', ';'.join(fc), '-map', '[v]', '-t', f'{end:.3f}', '-an', '-c:v', 'libx264', '-crf', '16',
                    '-preset', 'veryfast', '-pix_fmt', 'yuv420p', *BT709, '-r', str(FPS), str(out)], check=True)
    return out


def render(pres, src, p, caps, cards, credit, lk, work, out, music=None, draft=False):
    """cards: {beat: png}. Returns how far the presenter moved, why, and the sound levels."""
    end, moves = p['end'], slides(p['segs']); S = curve(moves)
    shift, why = shift_for(pres, p['segs'][-1][1], lk.get('split_shift'))
    top = top_track(src, p['shots'], moves, end, work, credit) if p['shots'] else None
    track = caption_track(caps, end, work, lk['font'], 'pill', 54)
    info = mix(pres, music, end, work / 'mix.wav', **level(lk))
    cy = int(lk.get('caption_y') or CAPTION_Y)
    args = ['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(pres), '-f', 'concat', '-safe', '0', '-i', str(track), '-i', str(work / 'mix.wav')]
    fc = [f'color=black:s={W}x{H}:r={FPS}:d={end:.3f},{AS709}[bg]',
          f'[0:v]setpts=PTS-STARTPTS,fps={FPS},scale={W}:{H}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop={W}:{H},setsar=1,{AS709}[h]',
          f"[bg][h]overlay=0:'{shift}*{S}':eval=frame:eof_action=repeat[a]"]
    last, k = 'a', 3
    if top:
        args += ['-i', str(top)]
        fc.append(f"[{last}][{k}:v]overlay=0:'-{TOP}+{TOP}*{S}':eval=frame:eof_action=repeat[b]"); last, k = 'b', k + 1
    if p.get('wide'):                                                # their clip over everything but the captions
        args += ['-i', str(top_track(src, p['wide'], [], end, work, credit, H))]
        on = '+'.join(f'between(t,{a},{z - 0.001:.3f})' for a, z, st, _ in p['segs'] if st == 'wide')
        fc.append(f"[{last}][{k}:v]overlay=0:0:eof_action=pass:enable='{on}'[w]"); last, k = 'w', k + 1
    fc.append(f'[1:v]fps={FPS},format=rgba[cp]')
    fc.append(f"[{last}][cp]overlay=0:'{cy - STRIP // 2}-({cy - TOP})*{S}':eval=frame:eof_action=pass[c]"); last = 'c'
    for j, (a, z, st, n) in enumerate(p['segs']):
        if st != 'card': continue
        args += ['-loop', '1', '-framerate', str(FPS), '-t', f'{end:.3f}', '-i', str(cards[n])]
        fc.append(f'[{k}:v]scale={W}:{H},setsar=1,format=rgba,fade=in:st={a}:d=0.12:alpha=1[k{j}]')
        fc.append(f"[{last}][k{j}]overlay=0:0:enable='between(t,{a},{z})'[d{j}]"); last, k = f'd{j}', k + 1
    if draft: fc.append(f'[{last}]scale={W // 2}:{H // 2}[z]'); last = 'z'
    subprocess.run([*args, '-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '2:a', '-t', f'{end:.3f}', '-c:v', 'libx264',
                    '-preset', 'ultrafast' if draft else 'medium', '-crf', '23' if draft else '17', '-pix_fmt', 'yuv420p', *BT709, '-r', str(FPS),
                    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(out)], check=True)
    return shift, why, info


def drift(a, b, span=6.0):
    """How far b's speech sits from a's, in seconds, near the start and near the end (loudness shapes compared)."""
    import numpy as np

    def env(src):
        raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(src), '-vn', '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'], capture_output=True).stdout
        x = np.abs(np.frombuffer(raw, dtype=np.float32)); n = len(x) // 80
        return x[:n * 80].reshape(n, 80).mean(1)                     # 100 values a second
    x, y = env(a), env(b); n, m, out = min(len(x), len(y)), 50, []
    w = min(int(span * 100), n - 2 * m)
    if w < 100: return None
    for at in (m, n - m - w):
        u = x[at:at + w] - x[at:at + w].mean(); best = (-2.0, 0)
        for k in range(-m, m + 1):
            v = y[at + k:at + k + w]; v = v - v.mean(); c = float((u * v).sum() / ((u * u).sum() * (v * v).sum() + 1e-12) ** 0.5)
            best = max(best, (c, k))
        out.append(best[1] / 100)
    return out
