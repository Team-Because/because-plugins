"""Raster images inside a print job: how sharp will they be at the finished size, and make them sharper.

  audit_svg(svg, final_width_pt)       -> list of images with their effective ppi at the finished size
  upscale_file(src, dst, factor)       -> enlarge one picture
  upscale_svg(src, dst, final_w, ppi)  -> copy of an SVG whose embedded pictures are enlarged to reach a target ppi

Two upscalers:
  esrgan  Real-ESRGAN (realesrgan-ncnn-vulkan, free). A neural net, it redraws plausible detail. Needs a download and a GPU
          (Apple Silicon / Vulkan). Used automatically when installed.
  smooth  Lanczos in 2x steps + gentle sharpening. Always available. Clean and sharp-looking, but it cannot invent detail.
"""
import base64, io, math, os, platform, re, shutil, subprocess, sys, tempfile, zipfile
import xml.etree.ElementTree as ET
from PIL import Image, ImageFilter

# effective ppi the printed picture needs, by how close people stand. (Hoardings are read from 10 m+, so 30-50 ppi is normal.)
VIEWING = {
    'handheld': (300, 'cards, flyers, brochures, packaging: read at arm\'s length'),
    'poster': (200, 'posters and menus on a wall: read at 0.5-1 m'),
    'display': (150, 'roll-up banners, standees, backdrops, stall panels: read at 1-2 m'),
    'banner': (100, 'large banners, flex signs, shop fascias: read at 2-5 m'),
    'hoarding': (50, 'hoardings, unipoles, building wraps: read from 5-20 m'),
    'billboard': (30, 'highway billboards: read from 20 m+'),
}
ESRGAN_URL = {
    'Darwin': 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip',
    'Windows': 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip',
    'Linux': 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-ubuntu.zip',
}
CACHE = os.path.join(os.path.expanduser('~'), '.cache', 'vector-to-print')
MAX_SIDE = 16000          # longest side of any enlarged picture, pixels
MAX_PIXELS = 120e6        # megapixel cap per picture, keeps memory and the PDF size sane
MAX_FACTOR = 8.0


def target_ppi(viewing=None, ppi=None):
    if ppi:
        return float(ppi), 'chosen by you'
    if viewing:
        if viewing not in VIEWING:
            raise ValueError('viewing must be one of: ' + ', '.join(VIEWING))
        return float(VIEWING[viewing][0]), VIEWING[viewing][1]
    return 150.0, 'default'


def guess_viewing(width_pt):
    """suggest a viewing class from the finished size (the user can override)"""
    longest_m = width_pt / 72 * 0.0254
    if longest_m < 0.5:
        return 'handheld'
    if longest_m < 1.0:
        return 'poster'
    if longest_m < 2.5:
        return 'display'
    if longest_m < 5:
        return 'banner'
    if longest_m < 15:
        return 'hoarding'
    return 'billboard'


# ------------------------------------------------------------------ engines
def find_esrgan():
    exe = 'realesrgan-ncnn-vulkan' + ('.exe' if platform.system() == 'Windows' else '')
    p = shutil.which(exe)
    if p:
        return p
    for root, _, files in os.walk(os.path.join(CACHE, 'esrgan')):
        if exe in files:
            return os.path.join(root, exe)
    return None


def install_esrgan():
    """download the official Real-ESRGAN release (about 50 MB) into the cache. Call only after the user said yes."""
    import urllib.request
    url = ESRGAN_URL.get(platform.system())
    if not url:
        raise RuntimeError('no Real-ESRGAN download for this system')
    dest = os.path.join(CACHE, 'esrgan')
    os.makedirs(dest, exist_ok=True)
    z = os.path.join(dest, 'esrgan.zip')
    print('Downloading Real-ESRGAN (about 50 MB) ...')
    urllib.request.urlretrieve(url, z)
    with zipfile.ZipFile(z) as zf:
        zf.extractall(dest)
    os.remove(z)
    exe = find_esrgan()
    if not exe:
        raise RuntimeError('downloaded, but the program was not found inside the zip')
    if platform.system() != 'Windows':
        os.chmod(exe, 0o755)
        subprocess.run(['xattr', '-dr', 'com.apple.quarantine', dest], capture_output=True)
    return exe


def engines():
    e = find_esrgan()
    return {'esrgan': e, 'smooth': True}


def _smooth(im, factor):
    """Lanczos in steps of at most 2x with a gentle unsharp pass after each; keeps edges crisp without halos"""
    cur = 1.0
    w0, h0 = im.size
    while cur < factor - 1e-6:
        step = min(2.0, factor / cur)
        cur *= step
        nw, nh = max(1, round(w0 * cur)), max(1, round(h0 * cur))
        im = im.resize((nw, nh), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.0 + 0.4 * math.log2(max(cur, 1)), percent=55, threshold=2))
    return im


def _esrgan(im, factor, exe):
    """4x neural upscale, then Lanczos to the exact size. 'x4plus' is for photos; works on RGB (alpha is scaled separately)."""
    tmp = tempfile.mkdtemp(prefix='vp_esrgan_')
    try:
        a, b = os.path.join(tmp, 'in.png'), os.path.join(tmp, 'out.png')
        alpha = im.getchannel('A') if im.mode == 'RGBA' else None
        im.convert('RGB').save(a)
        s = 2 if factor <= 2.0 else (3 if factor <= 3.0 else 4)
        model = 'realesrgan-x4plus' if s == 4 else 'realesr-animevideov3-x%d' % s
        cmd = [exe, '-i', a, '-o', b, '-n', model, '-s', str(s), '-f', 'png']
        r = subprocess.run(cmd, capture_output=True, text=True, cwd=os.path.dirname(exe))
        if r.returncode != 0 or not os.path.exists(b):
            raise RuntimeError('Real-ESRGAN failed: ' + (r.stderr or r.stdout)[-300:])
        out = Image.open(b).convert('RGB')
        out.load()
        tw, th = max(1, round(im.width * factor)), max(1, round(im.height * factor))
        if out.size != (tw, th):
            out = out.resize((tw, th), Image.LANCZOS)
        if alpha is not None:
            out = out.convert('RGBA')
            out.putalpha(alpha.resize((tw, th), Image.LANCZOS))
        return out
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def clamp_factor(w, h, factor):
    """largest factor we are willing to apply to a w x h picture"""
    factor = min(factor, MAX_FACTOR, MAX_SIDE / max(w, h), math.sqrt(MAX_PIXELS / (w * h)))
    return max(1.0, factor)


def upscale_image(im, factor, engine='auto'):
    """returns (image, engine_used, factor_applied)"""
    factor = clamp_factor(im.width, im.height, factor)
    if factor <= 1.001:
        return im, 'none', 1.0
    exe = find_esrgan() if engine in ('auto', 'esrgan') else None
    if engine == 'esrgan' and not exe:
        raise RuntimeError('Real-ESRGAN is not installed (run: vecprint.py setup --upscaler --yes)')
    if exe:
        try:
            return _esrgan(im, factor, exe), 'esrgan', factor
        except Exception as e:                      # a missing GPU etc. must not stop the job
            if engine == 'esrgan':
                raise
            print('  (Real-ESRGAN could not run: %s. Using the smooth enlarger.)' % str(e)[:120])
    return _smooth(im, factor), 'smooth', factor


def upscale_file(src, dst, factor, engine='auto', quality=93):
    im = Image.open(src)
    im.load()
    if im.mode not in ('RGB', 'RGBA', 'L'):
        im = im.convert('RGBA' if 'transparency' in im.info or im.mode in ('RGBA', 'LA', 'P') else 'RGB')
    out, used, f = upscale_image(im, factor, engine)
    ext = os.path.splitext(dst)[1].lower()
    if ext in ('.jpg', '.jpeg'):
        out.convert('RGB').save(dst, quality=quality, subsampling=0, dpi=(300, 300))
    else:
        out.save(dst)
    return {'engine': used, 'factor': round(f, 3), 'size': out.size}


# ------------------------------------------------------------------ SVG
def _len_pt(v):
    m = re.fullmatch(r'\s*([0-9.]+)\s*(px|pt|in|mm|cm|m|ft|pc|)\s*', v or '')
    if not m:
        return None
    return float(m.group(1)) * {'px': 0.75, 'pt': 1.0, 'in': 72.0, 'mm': 72 / 25.4, 'cm': 72 / 2.54, 'm': 7200 / 2.54, 'ft': 864.0, 'pc': 12.0, '': 0.75}[m.group(2)]


def _mat(tr):
    """scale factor (sqrt|det|) of an SVG transform list, translate/rotate ignored"""
    k = 1.0
    for name, args in re.findall(r'(\w+)\s*\(([^)]*)\)', tr or ''):
        n = [float(x) for x in re.split(r'[ ,]+', args.strip()) if x]
        if name == 'matrix' and len(n) == 6:
            k *= math.sqrt(abs(n[0] * n[3] - n[1] * n[2]))
        elif name == 'scale' and n:
            k *= math.sqrt(abs(n[0] * (n[1] if len(n) > 1 else n[0])))
    return k


def _load_href(href, base_dir):
    if href.startswith('data:'):
        m = re.match(r'data:([^;,]+)?(;base64)?,(.*)', href, re.S)
        if not m or not m.group(2) or 'svg' in (m.group(1) or ''):
            return None
        return Image.open(io.BytesIO(base64.b64decode(m.group(3))))
    p = href[7:] if href.startswith('file://') else href
    p = p if os.path.isabs(p) else os.path.join(base_dir, p)
    return Image.open(p) if os.path.exists(p) else None


def audit_svg(svg_path, final_width_pt=None):
    """every raster <image> in the SVG and how many pixels per inch it will have when the artwork is final_width_pt wide.
    final_width_pt None = at the size the SVG already is."""
    tree = ET.parse(svg_path)
    root = tree.getroot()
    w_pt = _len_pt(root.get('width'))
    vb = [float(x) for x in re.split(r'[ ,]+', root.get('viewBox', '').strip()) if x] if root.get('viewBox') else None
    if vb and len(vb) == 4:
        user_to_pt = (w_pt / vb[2]) if w_pt else 0.75
        art_w_pt = w_pt or vb[2] * 0.75
    else:
        user_to_pt = 0.75
        art_w_pt = w_pt or 0
    grow = (final_width_pt / art_w_pt) if (final_width_pt and art_w_pt) else 1.0
    base_dir = os.path.dirname(os.path.abspath(svg_path))
    out = []

    def walk(el, k):
        k = k * _mat(el.get('transform'))
        tag = el.tag.split('}')[-1]
        if tag == 'image':
            href = el.get('{http://www.w3.org/1999/xlink}href') or el.get('href') or ''
            try:
                iw, ih = float(el.get('width', 0)), float(el.get('height', 0))
            except ValueError:
                iw = ih = 0
            if href and iw > 0:
                try:
                    im = _load_href(href, base_dir)
                except Exception:
                    im = None
                if im is not None:
                    inches = iw * k * user_to_pt * grow / 72.0
                    out.append({'href': href, 'px': im.size, 'placed_in': inches, 'ppi': im.size[0] / inches if inches else 0,
                                'name': href[:40] if not href.startswith('data:') else 'embedded image'})
        for c in el:
            walk(c, k)
    walk(root, 1.0)
    return out, art_w_pt


def upscale_svg(src, dst, final_width_pt, ppi, engine='auto', quality=93):
    """write dst = src with every embedded picture enlarged enough to reach `ppi` at final_width_pt. returns a report list."""
    imgs, _ = audit_svg(src, final_width_pt)
    base_dir = os.path.dirname(os.path.abspath(src))
    text = open(src, encoding='utf-8').read()
    done = {}
    report = []
    need = {}
    for r in imgs:
        need[r['href']] = max(need.get(r['href'], 0), ppi / r['ppi'] if r['ppi'] else 1)
    for r in imgs:
        if r['href'] in done:
            continue
        done[r['href']] = None
        factor = need[r['href']]
        entry = {'name': r['name'], 'before_px': r['px'], 'before_ppi': r['ppi'], 'wanted_ppi': ppi}
        if factor <= 1.05:
            entry.update(engine='none', factor=1.0, after_px=r['px'], after_ppi=r['ppi'])
            report.append(entry)
            continue
        im = _load_href(r['href'], base_dir)
        im.load()
        has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
        im = im.convert('RGBA' if has_alpha else 'RGB')
        big, used, f = upscale_image(im, factor, engine)
        buf = io.BytesIO()
        if has_alpha:
            big.save(buf, 'PNG', optimize=False)
            mime = 'image/png'
        else:
            big.convert('RGB').save(buf, 'JPEG', quality=quality, subsampling=0)
            mime = 'image/jpeg'
        new = 'data:%s;base64,%s' % (mime, base64.b64encode(buf.getvalue()).decode())
        done[r['href']] = new
        entry.update(engine=used, factor=f, after_px=big.size, after_ppi=r['ppi'] * big.size[0] / r['px'][0],
                     capped=f + 1e-6 < factor)
        report.append(entry)
    for old, new in done.items():
        if new:
            text = text.replace(old, new)
    open(dst, 'w', encoding='utf-8').write(text)
    return report
