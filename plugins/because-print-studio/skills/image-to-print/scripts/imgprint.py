#!/usr/bin/env python3
"""image-to-print: turn a flat image or a mockup photo into (1) an editable layered SVG (live text, cleaned background)
and (2) hand it to vector-to-print for the print PDF + .ai. Needs: Pillow, numpy, opencv (cv2), tesseract. Mac + Windows."""
import argparse, base64, glob, io, json, os, re, shutil, subprocess, sys, tempfile, html

HERE = os.path.dirname(os.path.abspath(__file__))
VP = next((p for p in [os.path.join(HERE, '..', '..', 'vector-to-print', 'scripts'),
                       os.path.expanduser('~/.claude/skills/vector-to-print/scripts')] if os.path.exists(os.path.join(p, 'vecprint.py'))), None)
if VP:
    sys.path.insert(0, VP)

try:
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit('Needs numpy and Pillow: python3 -m pip install --user numpy pillow')


def die(m):
    print('\n' + m, file=sys.stderr)
    sys.exit(1)


def need_cv():
    try:
        import cv2
        return cv2
    except ImportError:
        die('OpenCV is needed: python3 -m pip install --user opencv-python-headless')


def tess():
    t = shutil.which('tesseract')
    if not t:
        for p in ('/opt/homebrew/bin/tesseract', '/usr/local/bin/tesseract', r'C:\Program Files\Tesseract-OCR\tesseract.exe'):
            if os.path.exists(p):
                return p
        die('Tesseract (text reader) is not installed. Mac: brew install tesseract   Windows: winget install -e --id UB-Mannheim.TesseractOCR')
    return t


def load(path):
    im = Image.open(path)
    im.load()
    if im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    return im.convert('RGB')


def length_pt(s):
    m = re.fullmatch(r'\s*([0-9]*\.?[0-9]+)\s*(mm|cm|m|in|ft|pt|px)?\s*', s)
    if not m:
        die('Cannot read size "%s" (examples: 4ft, 24in, 600mm)' % s)
    return float(m.group(1)) * {'mm': 72 / 25.4, 'cm': 72 / 2.54, 'm': 7200 / 2.54, 'in': 72.0, 'ft': 864.0, 'pt': 1.0, 'px': 1.0, None: 72.0}[m.group(2)]


# --------------------------------------------------------------------------- analyze
def analyze(a):
    im = load(a.image)
    w, h = im.size
    print('Image         : %d x %d px (%s)' % (w, h, os.path.basename(a.image)))
    dpi = Image.open(a.image).info.get('dpi')
    if dpi:
        print('Saved density : %s dpi (ignore; only the finished size matters)' % (dpi[0],))
    if a.width or a.height:
        if a.width:
            wi = length_pt(a.width) / 72
            hi = wi * h / w
        else:
            hi = length_pt(a.height) / 72
            wi = hi * w / h
        ppi = w / wi
        print('Finished size : %.1f x %.1f in  ->  %.0f ppi from this image' % (wi, hi, ppi))
        if ppi >= 250:
            print('  Sharp enough for close viewing.')
        elif ppi >= 100:
            print('  Fine for posters/banners seen from a distance; soft up close.')
        else:
            print('  LOW: pixelated up close. Ask for a larger original, or upscale (this skill does a smooth 2-4x; it cannot add real detail).')
    cv2 = need_cv()
    g = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2GRAY)
    quad = find_quad(cv2, np.array(im))
    if quad is not None:
        print('Looks like a MOCKUP/PHOTO: a flat artwork panel was found inside it. Run:  imgprint.py rectify "%s"' % a.image)
    else:
        print('Looks like a flat design (no surrounding scene found).')
    small = im.resize((max(1, w // 8), max(1, h // 8)))
    colors = len(set(small.quantize(64).getdata()))
    print('Colour variety: %s' % ('flat/few colours (tracing works well)' if colors < 24 else 'many colours / photo-like (keep as image, do not trace)'))
    try:
        t = subprocess.run([tess(), a.image, 'stdout', '--psm', '11'], capture_output=True, text=True).stdout
        words = [x for x in re.findall(r'[A-Za-z0-9]{3,}', t)][:12]
        print('Text found    : %s' % (' '.join(words) if words else 'none readable (English)'))
    except SystemExit:
        raise


# --------------------------------------------------------------------------- rectify (mockup -> flat artwork)
def order_pts(p):
    p = np.array(p, dtype='float32')
    s = p.sum(1)
    d = np.diff(p, axis=1)[:, 0]
    return np.array([p[np.argmin(s)], p[np.argmin(d)], p[np.argmax(s)], p[np.argmax(d)]], dtype='float32')   # TL TR BR BL


def hull_quad(cv2, c):
    hull = cv2.convexHull(c)
    per = cv2.arcLength(hull, True)
    for eps in (0.01, 0.015, 0.02, 0.03, 0.04, 0.06):
        ap = cv2.approxPolyDP(hull, eps * per, True)
        if len(ap) == 4:
            return ap.reshape(4, 2)
    return None


def find_quad(cv2, rgb):
    """Find a flat panel (poster/banner/screen) inside a photo: it differs from the surrounding scene colour."""
    h, w = rgb.shape[:2]
    scale = 800 / max(h, w)
    small = cv2.GaussianBlur(cv2.resize(rgb, (int(w * scale), int(h * scale))), (7, 7), 0).astype('float32')
    sh, sw = small.shape[:2]
    ring = np.concatenate([small[:6].reshape(-1, 3), small[-6:].reshape(-1, 3), small[:, :6].reshape(-1, 3), small[:, -6:].reshape(-1, 3)])
    bgc = np.median(ring, axis=0)
    if ring.std(axis=0).max() > 28:      # surroundings are not a plain wall/table: this is a full-bleed design, not a mockup scene
        return None
    dist = np.linalg.norm(small - bgc, axis=2)
    best = None
    for thr in (45, 30, 65, 20):
        m = (dist > thr).astype('uint8') * 255
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), 'uint8'))
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), 'uint8'))
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cs, key=cv2.contourArea, reverse=True)[:3]:
            ar = cv2.contourArea(c) / float(sh * sw)
            if ar < 0.08 or ar > 0.95:
                continue
            q = hull_quad(cv2, c)
            if q is None:
                continue
            if (q[:, 0].min() < 0.02 * sw) or (q[:, 1].min() < 0.02 * sh) or (q[:, 0].max() > 0.98 * sw) or (q[:, 1].max() > 0.98 * sh):
                continue
            fill = cv2.contourArea(c) / max(1.0, cv2.contourArea(q.astype('float32')))
            if fill > 0.9 and (best is None or ar > best[0]):
                best = (ar, q / scale)
        if best:
            break
    return None if best is None else order_pts(best[1])


def rectify(a):
    cv2 = need_cv()
    im = load(a.image)
    rgb = np.array(im)
    if a.corners:
        v = [float(x) for x in a.corners.split(',')]
        if len(v) != 8:
            die('--corners needs 8 numbers: x,y of top-left, top-right, bottom-right, bottom-left (pixels)')
        q = order_pts(np.array(v).reshape(4, 2))
    else:
        q = find_quad(cv2, rgb)
        if q is None:
            die('Could not find the artwork panel automatically. Look at the image and pass its four corners:\n  --corners "x,y,x,y,x,y,x,y"  (top-left, top-right, bottom-right, bottom-left, in pixels)')
    if a.inset:      # pull the corners inward so wall, edge and shadow fringes are not in the artwork
        c = q.mean(axis=0)
        q = (c + (q - c) * (1 - 2 * a.inset / 100.0)).astype('float32')
    tl, tr, br, bl = q
    wid = max(np.linalg.norm(tr - tl), np.linalg.norm(br - bl))
    hei = max(np.linalg.norm(bl - tl), np.linalg.norm(br - tr))
    if a.aspect:
        aw, ah = [float(x) for x in a.aspect.replace('x', ':').split(':')]
        hei = wid * ah / aw
        note = 'aspect set to %s' % a.aspect
    else:
        note = 'height estimated from the photo; perspective can distort it. Pass --aspect W:H (e.g. 2:3) if you know the real proportions'
    W, H = int(round(wid)), int(round(hei))
    M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
    out = cv2.warpPerspective(rgb, M, (W, H), flags=cv2.INTER_CUBIC)
    dst = a.out or os.path.splitext(a.image)[0] + '_flat.png'
    Image.fromarray(out).save(dst)
    pv = rgb.copy()
    cv2.polylines(pv, [q.astype('int32')], True, (255, 0, 0), max(3, rgb.shape[1] // 300))
    Image.fromarray(pv).save(os.path.splitext(dst)[0] + '_corners.jpg', quality=85)
    print('Flattened artwork: %s (%d x %d px)\n  %s\n  Check the corners drawn here: %s' % (dst, W, H, note, os.path.splitext(dst)[0] + '_corners.jpg'))
    print('  Only a flat panel (poster, banner, board, screen) can be un-warped. Curved things (mugs, T-shirt folds, bottles) cannot: ask for the original artwork.')
    return dst


# --------------------------------------------------------------------------- fonts (cached, not installed until chosen)
CAND = ['Inter', 'Montserrat', 'Poppins', 'Roboto', 'Open Sans', 'Lato', 'Oswald', 'Playfair Display', 'Merriweather', 'Raleway', 'Nunito',
        'Bebas Neue', 'Anton', 'Dancing Script', 'Pacifico', 'Roboto Slab', 'Lora', 'Archivo Black', 'Barlow', 'DM Sans', 'Work Sans',
        'Fira Sans', 'Josefin Sans', 'Cinzel', 'Caveat', 'Baloo 2', 'Source Sans 3', 'Quicksand', 'Rubik']
WMAP = {'thin': 100, 'extralight': 200, 'light': 300, 'regular': 400, 'medium': 500, 'semibold': 600, 'bold': 700, 'extrabold': 800, 'black': 900}


def cache_dir():
    d = os.path.join(os.path.expanduser('~'), '.cache', 'vector-to-print', 'fonts')
    os.makedirs(d, exist_ok=True)
    return d


def family_faces(fam, fetch=True):
    """[(file, weight_or_None_for_variable)] for the non-italic faces of a family."""
    import vp_fonts
    d = os.path.join(cache_dir(), re.sub(r'[^a-z0-9]', '', fam.lower()))
    files = sorted(glob.glob(os.path.join(d, '*.[to]tf')))
    if not files and fetch:
        try:
            files = vp_fonts.download_family(fam, d)
        except Exception:
            files = []
    faces = []
    for f in files:
        b = os.path.basename(f)
        if 'italic' in b.lower():
            continue
        if '[' in b:
            faces.append((f, 'var'))
        else:
            sty = re.sub(r'^.*-', '', os.path.splitext(b)[0]).lower()
            faces.append((f, WMAP.get(sty)))
    return [x for x in faces if x[1] is not None]


def faces_variants(fam):
    """List of (family, weight_int, path, is_var)."""
    out = []
    for path, w in family_faces(fam):
        if w == 'var':
            try:
                f = ImageFont.truetype(path, 40)
                axes = f.get_variation_axes()
            except Exception:
                continue
            names = [(ax.get('name') if isinstance(ax, dict) else getattr(ax, 'name', b'')) for ax in axes]
            wi = next((i for i, n in enumerate(names) if (n.decode() if isinstance(n, bytes) else n or '').lower() in ('weight', 'wght')), None)
            if wi is None:
                out.append((fam, 400, path, True))
                continue
            lo, hi = axes[wi]['minimum'], axes[wi]['maximum']
            for wt in (300, 400, 500, 600, 700, 800, 900):
                if lo <= wt <= hi:
                    out.append((fam, wt, path, True))
        else:
            out.append((fam, w, path, False))
    return out


def make_font(path, is_var, weight, size):
    f = ImageFont.truetype(path, max(4, int(round(size))))
    if is_var:
        try:
            axes = f.get_variation_axes()
            vals = []
            for ax in axes:
                n = ax.get('name')
                n = (n.decode() if isinstance(n, bytes) else n or '').lower()
                vals.append(weight if n in ('weight', 'wght') else ax.get('default', ax.get('minimum')))
            f.set_variation_by_axes(vals)
        except Exception:
            pass
    return f


# --------------------------------------------------------------------------- OCR
def ocr_lines(rgb, lang, min_conf):
    cv2 = need_cv()
    h, w = rgb.shape[:2]
    s = 2000 / max(h, w)
    s = min(max(s, 1.0), 3.0) if max(h, w) < 2000 else 1.0
    big = cv2.resize(rgb, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC) if s != 1 else rgb
    words = []
    gray = cv2.cvtColor(big, cv2.COLOR_RGB2GRAY)
    passes = [(v, psm) for v in (gray, 255 - gray, big) for psm in ('11', '3')]   # sparse + automatic layout, normal + inverted: each misses text the others find
    for variant, psm in passes:
        tmp = tempfile.NamedTemporaryFile(suffix='.png', delete=False)
        tmp.close()
        Image.fromarray(variant).save(tmp.name)
        p = subprocess.run([tess(), tmp.name, 'stdout', '--psm', psm, '-l', lang, 'tsv'], capture_output=True, text=True)
        os.unlink(tmp.name)
        if p.returncode != 0:
            die('Tesseract failed: ' + (p.stderr or '')[-300:] + '\nMissing language? Install it (Mac: brew install tesseract-lang).')
        for ln in p.stdout.splitlines()[1:]:
            c = ln.split('\t')
            if len(c) < 12 or c[0] != '5':
                continue
            t = c[11].strip()
            conf = float(c[10])
            if not t or conf < min_conf or not re.search(r'[A-Za-z0-9\u0900-\u0DFF]', t):
                continue
            x, y, ww, hh = [int(v) / s for v in c[6:10]]
            nw = {'t': t, 'x0': x, 'y0': y, 'x1': x + ww, 'y1': y + hh, 'conf': conf}
            dup = None
            for o in words:
                ix = min(o['x1'], nw['x1']) - max(o['x0'], nw['x0'])
                iy = min(o['y1'], nw['y1']) - max(o['y0'], nw['y0'])
                if ix > 0 and iy > 0 and ix * iy > 0.4 * min((o['x1'] - o['x0']) * (o['y1'] - o['y0']), ww * hh):
                    dup = o
                    break
            if dup is None:
                words.append(nw)
            elif nw['conf'] > dup['conf']:
                dup.update(nw)
    # group words into lines
    words.sort(key=lambda d: ((d['y0'] + d['y1']) / 2, d['x0']))
    lines = []
    for wd in words:
        cy = (wd['y0'] + wd['y1']) / 2
        hh = wd['y1'] - wd['y0']
        for L in lines:
            lh = L['y1'] - L['y0']
            lcy = (L['y0'] + L['y1']) / 2
            if abs(cy - lcy) < 0.45 * max(hh, lh) and abs(hh - lh) < 0.6 * max(hh, lh) and (-0.4 * hh <= wd['x0'] - L['x1'] <= 2.4 * hh or -0.4 * hh <= L['x0'] - wd['x1'] <= 2.4 * hh):
                L['words'].append(wd)
                L['x0'], L['y0'] = min(L['x0'], wd['x0']), min(L['y0'], wd['y0'])
                L['x1'], L['y1'] = max(L['x1'], wd['x1']), max(L['y1'], wd['y1'])
                break
        else:
            lines.append({'words': [wd], 'x0': wd['x0'], 'y0': wd['y0'], 'x1': wd['x1'], 'y1': wd['y1']})
    out = []
    for L in lines:
        L['words'].sort(key=lambda d: d['x0'])
        txt = ' '.join(x['t'] for x in L['words'])
        out.append({'text': txt, 'bbox': [L['x0'], L['y0'], L['x1'], L['y1']], 'conf': round(sum(x['conf'] for x in L['words']) / len(L['words']), 1)})
    return out


def text_mask(cv2, rgb, bbox, pad=4):
    h, w = rgb.shape[:2]
    x0, y0 = max(0, int(bbox[0]) - pad), max(0, int(bbox[1]) - pad)
    x1, y1 = min(w, int(bbox[2]) + pad), min(h, int(bbox[3]) + pad)
    crop = rgb[y0:y1, x0:x1].astype('float32')
    ring = np.concatenate([crop[0].reshape(-1, 3), crop[-1].reshape(-1, 3), crop[:, 0].reshape(-1, 3), crop[:, -1].reshape(-1, 3)])
    bg = np.median(ring, axis=0)
    d = np.linalg.norm(crop - bg, axis=2)
    thr = max(35.0, 0.45 * np.percentile(d, 98))
    m = d > thr
    return m, (x0, y0, x1, y1), bg, d


def text_style(cv2, rgb, bbox):
    m, (x0, y0, x1, y1), bg, d = text_mask(cv2, rgb, bbox)
    if m.sum() < 8:
        return None
    ys, xs = np.nonzero(m)
    tight = (x0 + xs.min(), y0 + ys.min(), x0 + xs.max() + 1, y0 + ys.max() + 1)
    crop = rgb[y0:y1, x0:x1].astype('float32')
    sel = m & (d >= np.percentile(d[m], 60))
    col = np.median(crop[sel], axis=0)
    return {'mask': m[ys.min():ys.max() + 1, xs.min():xs.max() + 1], 'tight': tight, 'color': '#%02X%02X%02X' % tuple(int(round(v)) for v in col), 'bg': bg}


def fit_font(path, is_var, weight, text, target_w):
    f = make_font(path, is_var, weight, 100)
    w100 = f.getlength(text)
    if w100 <= 0:
        return None, None
    size = 100 * target_w / w100
    return make_font(path, is_var, weight, size), size


def score_font(variant, text, mask, tight):
    fam, wt, path, is_var = variant
    tw, th = tight[2] - tight[0], tight[3] - tight[1]
    f, size = fit_font(path, is_var, wt, text, tw)
    if f is None or size < 4 or size > 4000:
        return -1, None
    try:
        bb = f.getbbox(text, anchor='ls')
    except Exception:
        return -1, None
    rw, rh = bb[2] - bb[0], bb[3] - bb[1]
    if rw < 2 or rh < 2:
        return -1, None
    img = Image.new('L', (rw + 8, rh + 8), 0)
    ImageDraw.Draw(img).text((4 - bb[0], 4 - bb[1]), text, font=f, fill=255, anchor='ls')
    r = np.array(img) > 128
    ys, xs = np.nonzero(r)
    r = r[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    H, W = max(r.shape[0], th), max(r.shape[1], tw)
    A = np.zeros((H, W), bool)
    B = np.zeros((H, W), bool)
    A[:mask.shape[0], :mask.shape[1]] = mask
    B[:r.shape[0], :r.shape[1]] = r
    iou = (A & B).sum() / max(1, (A | B).sum())
    return float(iou), {'size': size, 'bbox': bb}


def match_font(variants, text, st, forced=None):
    """Best weight of every family: {family: (score, variant, info)}."""
    per = {}
    for v in variants:
        if forced and v[0].lower() != forced.lower():
            continue
        sc, info = score_font(v, text, st['mask'], st['tight'])
        if info is not None and (v[0] not in per or sc > per[v[0]][0]):
            per[v[0]] = (sc, v, info)
    return per


# --------------------------------------------------------------------------- rebuild
def esc(s):
    return html.escape(s, quote=True)


def png_b64(im, jpeg=False):
    b = io.BytesIO()
    if jpeg:
        im.save(b, 'JPEG', quality=95, subsampling=0)
    else:
        im.save(b, 'PNG', optimize=False)
    return base64.b64encode(b.getvalue()).decode(), len(b.getvalue())


def rebuild(a):
    cv2 = need_cv()
    src = os.path.abspath(a.image)
    stem = os.path.splitext(os.path.basename(src))[0]
    out = os.path.abspath(a.out or os.path.join(os.path.dirname(src), stem + ' - Editable'))
    os.makedirs(out, exist_ok=True)
    im = load(src)
    rgb = np.array(im)
    h, w = rgb.shape[:2]
    print('Reading %s (%d x %d px) ...' % (os.path.basename(src), w, h))

    # 1. text lines (OCR, or an edited lines file)
    if a.lines:
        lines = json.load(open(a.lines, encoding='utf-8'))
        print('Using %d edited line(s) from %s' % (len(lines), a.lines))
    elif a.no_text:
        lines = []
    else:
        lines = ocr_lines(rgb, a.lang, a.min_conf)
    # 2. style + font per line
    variants = []
    if lines:
        fams = [a.font] if a.font else CAND
        print('Comparing %d font families against the lettering ...' % len(fams))
        for fam in fams:
            variants += faces_variants(fam)
        if not variants:
            die('No fonts could be downloaded (internet?). Re-run with --no-text, or check your connection.')
    cands = []
    for ln in lines:
        st = text_style(cv2, rgb, ln['bbox'])
        if not st or len(re.sub(r'\W', '', ln['text'])) < 2:
            continue
        cands.append((ln, st, match_font(variants, ln['text'], st, ln.get('font') or a.font)))
    # one design normally uses one or two families: prefer the family that fits the most lines, unless another is clearly better for a line
    tot = {}
    for _, _, per in cands:
        for fam, (sc, _, _) in per.items():
            tot[fam] = tot.get(fam, 0) + max(sc, 0)
    main = max(tot, key=tot.get) if tot else None
    res = []
    for ln, st, per in cands:
        if not per:
            continue
        top = max(per, key=lambda k: per[k][0])
        fam = main if (main in per and per[main][0] >= per[top][0] - 0.12) else top
        sc, v, info = per[fam]
        fam, wt, path, is_var = v
        res.append({'text': ln['text'], 'conf': ln.get('conf'), 'font': fam, 'weight': ln.get('weight', wt), 'size': round(info['size'], 1),
                    'color': ln.get('color', st['color']), 'match': round(sc, 2), 'tight': [int(t) for t in st['tight']], 'bbox': ln['bbox'],
                    '_font': (path, is_var, wt, info['size'])})
    # 3. clean background (text removed)
    mask = np.zeros((h, w), 'uint8')
    for r_ in res:
        m, (x0, y0, x1, y1), _, _ = text_mask(cv2, rgb, r_['bbox'], pad=6)
        mm = cv2.dilate(m.astype('uint8') * 255, np.ones((5, 5), 'uint8'), iterations=max(1, int(r_['size'] / 60)))
        mask[y0:y1, x0:x1] |= mm
    bg = cv2.inpaint(rgb, mask, 4, cv2.INPAINT_TELEA) if mask.any() else rgb
    # 4. enlarge so the editable file is sharp (browsers/Illustrator keep this resolution)
    # how much to enlarge: from the finished size and how close people stand (hoardings need far less than posters), else 2x for small pictures
    notes = []
    note_up = ''
    if a.upscale:
        up = float(a.upscale)
    elif a.width or a.height:
        import vp_images
        fw_in = (length_pt(a.width) if a.width else length_pt(a.height) * w / h) / 72.0
        v_ = a.viewing or vp_images.guess_viewing(fw_in * 72)
        want, why = vp_images.target_ppi(None if a.target_ppi else v_, a.target_ppi)
        have = w / fw_in
        up = max(1.0, want / have)
        note_up = '%d ppi now at %.0f in wide; want %d ppi (%s) -> enlarge x%.1f' % (have, fw_in, want, v_ + ': ' + why if not a.target_ppi else why, up)
    else:
        up = 2.0 if max(w, h) < 1800 else 1.0
    if up > 1.001:
        import vp_images
        big_, used_, f_ = vp_images.upscale_image(Image.fromarray(bg), up, a.engine)
        if f_ + 1e-6 < up:
            notes.append('Picture enlargement capped at x%.1f (size limit); it will be about %d ppi at the finished size. Ask for a bigger original.' % (f_, w * f_ / fw_in if (a.width or a.height) else 0))
        up = big_.size[0] / w
        bg_big = big_
        print('Background enlarged x%.2f with the %s enlarger%s' % (up, used_, ('  (' + note_up + ')') if note_up else ''))
        if used_ == 'smooth' and up > 3:
            notes.append('Background was enlarged x%.1f with the smooth enlarger: clean, but no new detail. Install the AI enlarger (vecprint.py setup --upscaler --yes) or ask for a bigger original.' % up)
    else:
        bg_big = Image.fromarray(bg)
    W, H = bg_big.size
    bg_png = os.path.join(out, stem + '_background.png')
    bg_big.save(bg_png)
    # 5. SVG
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="%d" height="%d" viewBox="0 0 %d %d">' % (W, H, W, H)]
    if a.background == 'trace':
        try:
            import vp_trace
        except ImportError:
            die('vector-to-print is not installed (needed for tracing).')
        tsvg = vp_trace.trace(bg_png, os.path.join(out, stem + '_traced.svg'), a.trace_mode)
        t = open(tsvg, encoding='utf-8').read()
        mw = re.search(r'<svg[^>]*width="(\d+)"[^>]*height="(\d+)"', t)
        tw, th = (int(mw.group(1)), int(mw.group(2))) if mw else (W, H)
        inner = re.sub(r'^.*?<svg[^>]*>', '', t, count=1, flags=re.S).rsplit('</svg>', 1)[0]
        parts.append('<g id="Background-traced" transform="scale(%g %g)">%s</g>' % (W / tw, H / th, inner))
        notes.append('Background was TRACED into flat vector shapes: gradients and photos become banded blobs. Compare with the original.')
    else:
        photo = len(set(bg_big.resize((max(1, W // 8), max(1, H // 8))).quantize(64).getdata())) >= 24
        data, size = png_b64(bg_big, jpeg=photo and W * H > 4_000_000)
        mime = 'image/jpeg' if (photo and W * H > 4_000_000) else 'image/png'
        parts.append('<image id="Background" x="0" y="0" width="%d" height="%d" xlink:href="data:%s;base64,%s"/>' % (W, H, mime, data))
    for i, r_ in enumerate(res):
        path, is_var, wt, sz = r_['_font']
        f = make_font(path, is_var, wt, sz)
        bb = f.getbbox(r_['text'], anchor='ls')
        x = (r_['tight'][0] - bb[0]) * up
        y = (r_['tight'][1] - bb[1]) * up
        r_['svg_x'], r_['svg_y'] = round(x, 1), round(y, 1)
        parts.append('<text id="Text-%d" x="%.1f" y="%.1f" font-family="%s" font-weight="%d" font-size="%.1f" fill="%s">%s</text>'
                     % (i + 1, x, y, esc(r_['font']), int(r_['weight']), r_['size'] * up, r_['color'], esc(r_['text'])))
    parts.append('</svg>')
    svg = os.path.join(out, stem + '_editable.svg')
    open(svg, 'w', encoding='utf-8').write('\n'.join(parts))
    # 6. independent check: draw the rebuilt design with Pillow and compare to the original
    chk = bg_big.copy()
    dr = ImageDraw.Draw(chk)
    for r_ in res:
        path, is_var, wt, sz = r_['_font']
        dr.text((r_['svg_x'], r_['svg_y']), r_['text'], font=make_font(path, is_var, wt, sz * up), fill=r_['color'], anchor='ls')
    orig_big = im.resize((W, H), Image.LANCZOS)
    diff = np.abs(np.array(chk).astype(int) - np.array(orig_big).astype(int)).sum(2)
    pct = float((diff > 90).mean() * 100)
    side = Image.new('RGB', (W * 3, H), (255, 255, 255))
    side.paste(orig_big, (0, 0))
    side.paste(chk, (W, 0))
    side.paste(Image.fromarray(np.clip(diff, 0, 255).astype('uint8')).convert('RGB'), (2 * W, 0))
    cmp_ = os.path.join(out, stem + '_compare.jpg')
    side.resize((min(2400, W * 3), int(H * min(2400, W * 3) / (W * 3)))).save(cmp_, quality=88)
    rep = {'source': src, 'size_px': [W, H], 'upscale': up, 'background': a.background, 'lines': [{k: v for k, v in r_.items() if k != '_font'} for r_ in res],
           'differs_pct': round(pct, 2), 'notes': notes}
    json.dump(rep['lines'], open(os.path.join(out, stem + '_lines.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    json.dump(rep, open(os.path.join(out, stem + '_rebuild.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print('\n=== REBUILT AS EDITABLE ===')
    print('%-3s %-34s %-18s %-5s %-8s %s' % ('#', 'Text (check spelling!)', 'Font', 'Wt', 'Match', 'Colour'))
    for i, r_ in enumerate(res):
        flag = '' if r_['match'] >= 0.45 else '  <- weak match, ask or choose a font'
        print('%-3d %-34s %-18s %-5d %-8s %s%s' % (i + 1, r_['text'][:34], r_['font'], int(r_['weight']), r_['match'], r_['color'], flag))
    if not res:
        print('(no text layers)')
    print('\nRebuilt vs original: %.1f%% of pixels differ (open the compare image)' % pct)
    for n in notes:
        print('NOTE: ' + n)
    print('NOTE: text is rebuilt from what the reader saw: wrong letters or fonts are possible, and text over photos leaves smudges in the background. Review the compare image.')
    print('\nFiles:\n  %s\n  %s\n  %s\n  %s' % (svg, bg_png, cmp_, os.path.join(out, stem + '_lines.json')))
    return svg


# --------------------------------------------------------------------------- print (rebuild + vector-to-print build)
def to_print(a, rest):
    if not VP:
        die('The vector-to-print skill is needed for the print step but was not found in ~/.claude/skills/vector-to-print')
    svg = rebuild(a)
    cmd = [sys.executable, os.path.join(VP, 'vecprint.py'), 'build', svg, '--auto-fonts'] + rest
    for flag, val in (('--width', a.width), ('--height', a.height), ('--viewing', a.viewing), ('--target-ppi', a.target_ppi)):
        if val and flag not in rest:
            cmd += [flag, str(val)]
    if '--name' not in rest:
        cmd += ['--name', os.path.splitext(os.path.basename(a.image))[0]]
    print('\n--- print step: ' + ' '.join(os.path.basename(c) if i < 2 else c for i, c in enumerate(cmd)))
    sys.exit(subprocess.run(cmd).returncode)


def main():
    ap = argparse.ArgumentParser(description='image / mockup -> editable + print')
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('analyze')
    p.add_argument('image')
    p.add_argument('--width')
    p.add_argument('--height')
    p = sub.add_parser('rectify')
    p.add_argument('image')
    p.add_argument('--corners')
    p.add_argument('--aspect')
    p.add_argument('--inset', type=float, default=1.5, help='percent to trim from each edge (default 1.5)')
    p.add_argument('--out')
    for name in ('rebuild', 'print'):
        p = sub.add_parser(name)
        p.add_argument('image')
        p.add_argument('--out')
        p.add_argument('--lang', default='eng')
        p.add_argument('--min-conf', type=float, default=55)
        p.add_argument('--upscale', type=float, help='enlarge the picture by this much (default: worked out from --width and --viewing)')
        p.add_argument('--width', help='finished width, e.g. 4ft (lets the enlargement match the print size)')
        p.add_argument('--height')
        p.add_argument('--viewing', choices=['handheld', 'poster', 'display', 'banner', 'hoarding', 'billboard'])
        p.add_argument('--target-ppi', type=float)
        p.add_argument('--engine', choices=['auto', 'esrgan', 'smooth'], default='auto')
        p.add_argument('--font', help='force one font family for all text')
        p.add_argument('--lines', help='edited *_lines.json to use instead of reading the text again')
        p.add_argument('--no-text', action='store_true', help='keep text as part of the picture')
        p.add_argument('--background', choices=['raster', 'trace'], default='raster')
        p.add_argument('--trace-mode', choices=['logo', 'icon', 'illustration', 'detailed'], default='illustration')
    a, rest = ap.parse_known_args()
    if a.cmd == 'analyze':
        analyze(a)
    elif a.cmd == 'rectify':
        rectify(a)
    elif a.cmd == 'rebuild':
        rebuild(a)
    else:
        to_print(a, rest)


if __name__ == '__main__':
    main()
