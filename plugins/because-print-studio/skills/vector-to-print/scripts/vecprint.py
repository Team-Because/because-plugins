#!/usr/bin/env python3
"""Vector -> print files. Any SVG / PDF / EPS / AI in; an editable Illustrator file and a print PDF out.

  vecprint.py inspect FILE [--work DIR]
  vecprint.py build   FILE [--width 4ft | --height 2m | --size 24x36in | --scale 12] [options]

Drives Adobe Illustrator through osascript. The source file is opened, never saved over.
"""
import argparse, glob, hashlib, json, os, platform, re, shutil, subprocess, sys, tempfile, zlib

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFont
except ImportError:
    sys.exit('Pillow is missing. Install with: python3 -m pip install --user pillow')

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vp_setup, vp_trace, vp_fonts, vp_images   # noqa: E402
EXTS = {'svg', 'svgz', 'pdf', 'ai', 'eps'}
UNITS = {'in': 72.0, 'ft': 864.0, 'mm': 72 / 25.4, 'cm': 72 / 2.54, 'm': 7200 / 2.54, 'pt': 1.0, 'px': 1.0}
GENERIC = {'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace',
           'ui-rounded', 'emoji', 'math', 'fangsong', 'inherit', 'initial', 'unset', '-apple-system', 'blinkmacsystemfont'}
PRESETS = {'x4': '[PDF/X-4:2008]', 'hq': '[High Quality Print]', 'press': '[Press Quality]', 'x1a': '[PDF/X-1a:2001]'}


def die(msg):
    sys.exit('\n' + msg)


def sha(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- units
def length_pt(text, default_unit='in'):
    m = re.fullmatch(r'\s*([0-9]*\.?[0-9]+)\s*([a-zA-Z]*)\s*', str(text))
    if not m:
        die('Cannot read the length "%s". Examples: 4ft, 24in, 600mm, 1.2m' % text)
    unit = (m.group(2) or default_unit).lower()
    if unit not in UNITS:
        die('Unknown unit "%s". Use in, ft, mm, cm, m, pt.' % unit)
    return float(m.group(1)) * UNITS[unit], unit


def size_pt(text):
    m = re.fullmatch(r'\s*([0-9]*\.?[0-9]+)\s*[x×]\s*([0-9]*\.?[0-9]+)\s*([a-zA-Z]*)\s*', text)
    if not m:
        die('Cannot read the size "%s". Example: 24x36in or 600x900mm' % text)
    unit = (m.group(3) or 'in').lower()
    if unit not in UNITS:
        die('Unknown unit "%s". Use in, ft, mm, cm, m, pt.' % unit)
    return float(m.group(1)) * UNITS[unit], float(m.group(2)) * UNITS[unit], unit


def fmt_len(pt):
    def trim(v, nd):
        return ('%.*f' % (nd, v)).rstrip('0').rstrip('.')
    inch = pt / 72.0
    text = trim(inch, 2) + ' in'
    ft, rem = divmod(inch, 12)
    if ft >= 1:
        text += ' = %d ft %s in' % (ft, trim(rem, 1))
    return '%s (%d mm)' % (text, round(pt / UNITS['mm']))


def fmt_wh(w, h):
    return '%s x %s' % (fmt_len(w), fmt_len(h))


# ---------------------------------------------------------------- illustrator
def _slashes(v):
    """ExtendScript wants forward slashes, also on Windows."""
    if isinstance(v, str) and os.sep == '\\':
        return v.replace('\\', '/')
    if isinstance(v, dict):
        return {k: _slashes(x) for k, x in v.items()}
    return v


def run_jsx(name, cfg, work):
    cfg = {k: (_slashes(v) if k in ('source', 'work', 'outDir') else v) for k, v in cfg.items()}
    code = 'var CFG=' + json.dumps(cfg) + ';\n'
    for f in ('common.jsx', name + '.jsx'):
        code += open(os.path.join(HERE, 'jsx', f), encoding='utf-8').read() + '\n'
    path = os.path.join(work, '_run_%s.jsx' % name)
    open(path, 'w', encoding='utf-8').write(code)
    if platform.system() == 'Windows':
        vbs = os.path.join(work, '_run_%s.vbs' % name)
        open(vbs, 'w').write('Set app = CreateObject("Illustrator.Application")\r\nWScript.Echo app.DoJavaScriptFile("%s")\r\n' % path.replace('"', ''))
        p = subprocess.run(['cscript', '//nologo', vbs], capture_output=True, text=True)
        out = (p.stdout or '').strip()
        if p.returncode and not out:
            die('Could not run Illustrator:\n' + (p.stderr or '').strip())
        return out
    script = ('with timeout of 1500 seconds\ntell application id "com.adobe.illustrator" to do javascript '
              '(read POSIX file %s as «class utf8»)\nend timeout' % json.dumps(path, ensure_ascii=False))
    p = subprocess.run(['osascript', '-e', script], capture_output=True, text=True)
    out = (p.stdout or '').strip()
    if p.returncode and not out:
        err = (p.stderr or '').strip()
        if 'not allowed' in err or '-1743' in err:
            die('macOS blocked the script from controlling Illustrator. Allow it in System Settings > Privacy & Security > Automation, then run again.')
        die('Could not run Illustrator:\n' + err)
    return out


# ---------------------------------------------------------------- svg fonts
def svg_font_families(path):
    """First family of every font-family in an SVG (what Illustrator will try to use)."""
    try:
        data = open(path, 'rb').read()
        if path.lower().endswith('svgz'):
            data = zlib.decompress(data, 31)
        text = data.decode('utf-8', 'ignore')
    except Exception:
        return []
    text = re.sub(r'data:[^"\')\s]{200,}', 'data:', text)   # drop embedded base64 blobs
    found = []
    for m in re.finditer(r'font-family\s*[:=]\s*("([^"]*)"|\'([^\']*)\'|([^;"\'}>]+))', text):
        val = m.group(2) or m.group(3) or m.group(4) or ''
        first = val.split(',')[0].strip().strip('"\'').strip()
        # attribute values quoted with &quot; / &apos;
        first = first.replace('&quot;', '').replace('&apos;', '').strip()
        if first and first.lower() not in GENERIC and first not in found:
            found.append(first)
    return found


def source_checks(src):
    ext = src.rsplit('.', 1)[-1].lower() if '.' in src else ''
    if not os.path.isfile(src):
        die('File not found: ' + src)
    if ext not in EXTS:
        if ext in ('png', 'jpg', 'jpeg', 'gif', 'webp', 'tif', 'tiff', 'bmp', 'heic'):
            die('"%s" is a pixel image, not a vector. Turn it into a vector first:\n  vecprint.py trace "%s" --mode logo|icon|illustration|detailed\nthen build from the traced SVG.' % (os.path.basename(src), src))
        if ext == 'cdr':
            die('CorelDRAW files do not open reliably in Illustrator. Export the design from CorelDRAW as PDF or SVG first.')
        die('Unsupported file type ".%s". This works with SVG, PDF, EPS and AI.' % ext)
    return ext


# ---------------------------------------------------------------- pdf facts (no external tools)
def pdf_facts(path):
    data = open(path, 'rb').read()
    chunks = [data]
    for m in re.finditer(rb'stream\r?\n', data):
        s = m.end()
        e = data.find(b'endstream', s)
        if e < 0 or e - s > 60_000_000:
            continue
        head = data[max(0, s - 400):s]
        if b'/Subtype/Image' in head.replace(b' ', b'') or b'/DCTDecode' in head:
            continue
        try:
            chunks.append(zlib.decompress(data[s:e].strip(b'\r\n')))
        except Exception:
            pass
    big = b'\n'.join(chunks)

    um = re.search(rb'/UserUnit\s+([\d.]+)', big)
    unit_ = float(um.group(1)) if um else 1.0      # Large Canvas PDFs store the page at 1/10 with UserUnit 10

    def box(name):
        m = re.search(rb'/' + name + rb'\s*\[([^\]]+)\]', big)
        if not m:
            return None
        try:
            a = [float(v) for v in m.group(1).split()]
            return {'w': (a[2] - a[0]) * unit_, 'h': (a[3] - a[1]) * unit_}
        except Exception:
            return None

    imgs = []
    for m in re.finditer(rb'/Subtype\s*/Image', big):
        seg = big[max(0, m.start() - 300):m.end() + 300]
        w = re.search(rb'/Width\s+(\d+)', seg)
        h = re.search(rb'/Height\s+(\d+)', seg)
        imgs.append((int(w.group(1)) if w else 0, int(h.group(1)) if h else 0))
    return {
        'user_unit': unit_, 'media': box(b'MediaBox'), 'trim': box(b'TrimBox'), 'bleed': box(b'BleedBox'),
        'pages': len(re.findall(rb'/Type\s*/Page\b', big)),
        'fonts': len(re.findall(rb'/Type\s*/Font\b', big)),
        'images': imgs,
        'x4': b'PDF/X-4' in big, 'output_intent': b'/OutputIntent' in big,
        'links': len(re.findall(rb'/URI\b', big)),
    }


def render_pdf(pdf, out_png, longest=1600):
    """Render page 1 with macOS' own renderer, or Ghostscript. Independent of whatever made the PDF."""
    if shutil.which('sips'):
        subprocess.run(['sips', '-s', 'format', 'png', '--resampleHeightWidthMax', str(longest), pdf, '--out', out_png], capture_output=True, text=True)
        if os.path.exists(out_png):
            return True
    gs = vp_setup.find_gs()
    if gs:
        subprocess.run([gs, '-q', '-dBATCH', '-dNOPAUSE', '-dFirstPage=1', '-dLastPage=1', '-sDEVICE=png16m', '-r72', '-dTextAlphaBits=4',
                        '-dGraphicsAlphaBits=4', '-o', out_png, pdf], capture_output=True, text=True)
        if os.path.exists(out_png):
            im = Image.open(out_png)
            f = longest / max(im.size)
            if f > 1.01:   # redo at a higher resolution so the check is sharp
                dpi = int(72 * f)
                subprocess.run([gs, '-q', '-dBATCH', '-dNOPAUSE', '-dFirstPage=1', '-dLastPage=1', '-sDEVICE=png16m', '-r%d' % dpi,
                                '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', '-o', out_png, pdf], capture_output=True, text=True)
            return True
    return False


def flat_rgb(path, bg=(255, 255, 255)):
    im = Image.open(path).convert('RGBA')
    base = Image.new('RGBA', im.size, bg + (255,))
    base.alpha_composite(im)
    return base.convert('RGB')


def font(size, bold=False):
    for p in ('/System/Library/Fonts/Supplemental/Arial%s.ttf' % (' Bold' if bold else ''), '/System/Library/Fonts/Helvetica.ttc'):
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            pass
    return ImageFont.load_default()


def image_diff(a_path, b_path, width=700):
    """Share of pixels that visibly differ between two renders of the same art (tolerant of anti-aliasing and colour-profile shifts)."""
    a, b = flat_rgb(a_path), flat_rgb(b_path)
    h = max(1, round(width * a.height / a.width))
    a, b = a.resize((width, h), Image.LANCZOS), b.resize((width, h), Image.LANCZOS)
    d = ImageChops.difference(a, b).convert('L')
    px = d.getdata()
    bad = sum(1 for v in px if v > 48)
    return 100.0 * bad / len(px), d


def make_preview(render_png, out_jpg, lines):
    art = flat_rgb(render_png)
    art.thumbnail((1600, 1600))
    pad, foot = 40, 120
    W = max(art.width + 2 * pad, 900)
    canvas = Image.new('RGB', (W, art.height + 2 * pad + foot), (232, 232, 235))
    d = ImageDraw.Draw(canvas)
    x = (W - art.width) // 2
    d.rectangle([x - 1, pad - 1, x + art.width, pad + art.height], outline=(150, 150, 158))
    canvas.paste(art, (x, pad))
    y = pad + art.height + 22
    d.text((pad, y), lines[0], font=font(30, True), fill=(35, 35, 40))
    for i, t in enumerate(lines[1:3]):
        d.text((pad, y + 42 + i * 30), t, font=font(22), fill=(90, 90, 100))
    canvas.save(out_jpg, quality=92)



# ---------------------------------------------------------------- fonts: find, install, swap
def rewrite_svg_fonts(src, mapping, dst):
    text = open(src, 'rb').read().decode('utf-8', 'ignore')

    def fix(m):
        val = m.group(0)
        for old, new in mapping.items():
            val = re.sub(re.escape(old), new, val, flags=re.I)
        return val
    text = re.sub(r'font-family\s*[:=]\s*("[^"]*"|\'[^\']*\'|[^;"\'}>]+)', fix, text)
    open(dst, 'w', encoding='utf-8').write(text)


def resolve_fonts(missing, style=None):
    """Install a free font for every missing one. Returns {original: replacement} (equal when the font itself was installable)."""
    mapping = {}
    for fam in missing:
        try:                                   # maybe it IS a Google font
            vp_fonts.install(fam)
            mapping[fam] = fam
            continue
        except vp_fonts.FontError:
            pass
        repl, why = vp_fonts.suggest(fam, style)
        if not repl:
            die('No close free font found for "%s".\nAsk the user for the font file (vecprint.py fonts install-file <file>) or what it looks like (sans, serif, script, rounded, display).' % fam)
        print('Font "%s" is not available -> using %s (%s)' % (fam, repl, why))
        try:
            vp_fonts.install(repl)
        except vp_fonts.FontError as e:
            die(str(e))
        mapping[fam] = repl
    return mapping


def parse_recolor(items):
    out = []
    for it in items or []:
        m = re.fullmatch(r'\s*#?([0-9a-fA-F]{6})\s*=\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*', it)
        if not m:
            die('Cannot read --recolor "%s". Use: "#E31B23=0,100,100,0" (hex = C,M,Y,K percent)' % it)
        h = m.group(1)
        out.append({'hex': '#' + h.upper(), 'rgb': [int(h[i:i + 2], 16) for i in (0, 2, 4)], 'cmyk': [float(m.group(i)) for i in (2, 3, 4, 5)]})
    return out


# ---------------------------------------------------------------- commands
def base_cfg(args, src, ext, work):
    return {'source': src, 'ext': ext, 'sourceName': os.path.basename(src), 'work': work,
            'page': getattr(args, 'page', 1) or 1, 'fontFamilies': svg_font_families(src) if ext in ('svg', 'svgz') else []}


def inspect(args):
    src = os.path.abspath(os.path.expanduser(args.file))
    ext = source_checks(src)
    work = os.path.abspath(args.work) if args.work else tempfile.mkdtemp(prefix='vecprint_')
    os.makedirs(os.path.join(work, 'inspect'), exist_ok=True)
    before = sha(src)
    out = run_jsx('inspect', base_cfg(args, src, ext, work), work)
    if not out.startswith('OK'):
        die('Illustrator could not read this file:\n' + out)
    rep = json.load(open(os.path.join(work, 'inspect', 'report.json'), encoding='utf-8'))
    show_report(rep)
    print('\nLook at: %s/inspect/source_art.png' % work)
    print('Original unchanged:', sha(src) == before)


def show_report(rep):
    print('Colour mode : %s' % rep['colorSpace'])
    for a in rep['artboards']:
        print('Artboard    : %-14s %s' % (a['name'], fmt_wh(a['w'], a['h'])))
    if rep.get('art'):
        a = rep['art']
        k = rep.get('art_scale', 1)      # Large Canvas files report coordinates at 1/10
        print('Painted art : %s' % fmt_wh((a[2] - a[0]) * k, (a[1] - a[3]) * k))
    print('Layers      : %s' % ', '.join(rep['layers']))
    print('Text frames : %d   fonts: %s' % (rep['textFrames'], '; '.join('%s x%d' % (k, v) for k, v in rep['fonts'].items()) or '-'))
    for f in rep.get('fontCheck', []):
        if not f['installed']:
            print('  MISSING FONT: %s (Illustrator will substitute it)' % f['family'])
    print('Strokes     : %d (gradient %d, pattern %d)   gradient fills %d   clip groups %d' %
          (rep['strokes'], rep['gradientStrokes'], rep['patternStrokes'], rep['gradientFills'], rep['clipGroups']))
    print('Images      : %d linked, %d embedded %s' % (len(rep['placed']), len(rep['raster']),
          ('(' + ', '.join('%sppi' % round(r['ppi']) for r in rep['raster'][:6]) + ')') if rep['raster'] else ''))
    for p in rep['placed']:
        if p == 'MISSING LINK':
            print('  MISSING LINK: a linked image cannot be found')
    print('Other       : %d symbols, %d live effects/blends, %d meshes, %d hidden items, %d hidden layers, %d unpainted paths' %
          (rep['symbols'], rep['plugin'], rep['mesh'], rep['hiddenItems'], rep['hiddenLayers'], rep['emptyPaths']))
    if rep['spotColors']:
        print('Spot colours: %s' % ', '.join(rep['spotColors']))


def build(args):
    src = os.path.abspath(os.path.expanduser(args.file))
    ext = source_checks(src)
    stem = re.sub(r'[^A-Za-z0-9]+', '-', os.path.splitext(os.path.basename(src))[0]).strip('-') or 'Design'
    base = re.sub(r'[^A-Za-z0-9]+', '-', args.name).strip('-') if args.name else stem
    out = os.path.abspath(os.path.expanduser(args.out)) if args.out else os.path.join(os.path.dirname(src), '%s - Print Files' % stem)
    work = os.path.abspath(args.work) if args.work else tempfile.mkdtemp(prefix='vecprint_')
    for d in ('verify', 'inspect'):
        os.makedirs(os.path.join(work, d), exist_ok=True)
    os.makedirs(out, exist_ok=True)

    cfg = base_cfg(args, src, ext, work)
    cfg.update({'outDir': out, 'base': base, 'cmyk': not args.keep_rgb, 'aiText': args.ai_text, 'keepStrokes': args.keep_strokes,
                'cropToArt': args.crop_to_art, 'pad': length_pt(args.pad)[0] if args.pad else 0, 'downsample': args.downsample,
                'overwrite': args.overwrite, 'allowMissingFonts': args.allow_missing_fonts, 'aiCompat': args.ai_compat})
    unit = 'in'
    if args.size:
        cfg['width'], cfg['height'], unit = size_pt(args.size)
    if args.width:
        cfg['width'], unit = length_pt(args.width)
    if args.height:
        cfg['height'], u = length_pt(args.height)
        unit = u if not args.width else unit
    if args.scale:
        if args.scale <= 0:
            die('--scale must be above 0')
        cfg['scale'] = args.scale
    if args.size and (args.width or args.height):
        die('Use --size on its own, or --width / --height.')
    if args.scale and (args.size or args.width or args.height):
        die('Use --scale on its own, or a target size.')
    if max(cfg.get('width') or 0, cfg.get('height') or 0) > 2270 * 72:
        die('That is over Illustrator\'s largest page (2270 in / 57 m). Split it into panels.')
    cfg['unit'] = args.unit or ('in' if unit in ('px', 'pt') else unit)
    cfg['bleed'] = length_pt(args.bleed, 'mm')[0] if args.bleed else 0
    preset = PRESETS.get(args.pdf_preset, args.pdf_preset)
    if args.keep_rgb and args.pdf_preset == 'x4':
        preset = PRESETS['hq']
    cfg['pdfPreset'] = preset

    cfg['recolor'] = parse_recolor(args.recolor)
    eng = args.engine if args.engine != 'auto' else vp_setup.engine()
    if not eng:
        die('No print engine is installed (neither Illustrator nor Inkscape).\nRun: vecprint.py setup --yes   (installs the free engine), then try again.')
    if eng == 'illustrator' and not vp_setup.find_illustrator():
        die('Illustrator was not found on this computer. Use --engine open, or run: vecprint.py setup --yes')
    before = sha(src)
    tmp_svg = None
    tmp_up = None
    font_base = src

    def use_mapping(mapping):
        nonlocal tmp_svg, font_base
        if any(k != v for k, v in mapping.items()):
            tmp_svg = os.path.join(os.path.dirname(src), '.vp_tmp_%s.svg' % stem)   # next to the original so relative image links still work
            rewrite_svg_fonts(font_base, mapping, tmp_svg)
            cfg['source'] = tmp_svg
            cfg['fontFamilies'] = [mapping.get(f, f) for f in cfg['fontFamilies']]
    try:
        if args.upscale_images:
            if ext != 'svg':
                print('NOTE: --upscale-images only works on SVG sources. For %s the pictures keep their resolution; see the ppi in the report and use vecprint.py upscale on the originals.' % ext.upper())
            else:
                _, art_w = vp_images.audit_svg(src)
                fw = final_width_from_args(args, art_w)
                v, ppi, why = resolve_target(args, fw)
                tmp_up = os.path.join(os.path.dirname(src), '.vp_up_%s.svg' % stem)
                print('Enlarging pictures to %d ppi at %s wide (%s%s) ...' % (ppi, fmt_len(fw), (v + ': ') if v else '', why))
                rows = vp_images.upscale_svg(src, tmp_up, fw, ppi, args.upscaler)
                for r in rows:
                    if r['engine'] == 'none':
                        print('  %-18s %d x %d px, %.0f ppi: already sharp enough' % (r['name'][:18], r['before_px'][0], r['before_px'][1], r['before_ppi']))
                    else:
                        print('  %-18s %d x %d -> %d x %d px  (%.0f -> %.0f ppi, %s%s)' % (r['name'][:18], r['before_px'][0], r['before_px'][1], r['after_px'][0], r['after_px'][1],
                              r['before_ppi'], r['after_ppi'], r['engine'], ', capped: ask for a bigger original' if r.get('capped') else ''))
                cfg['source'] = tmp_up
                font_base = tmp_up
                cfg['fontFamilies'] = svg_font_families(tmp_up)
        fmap = {}
        for pair in args.font_map or []:
            if '=' not in pair:
                die('--font-map needs "Original=Replacement"')
            a_, b_ = pair.split('=', 1)
            fmap[a_.strip()] = b_.strip()
        if fmap:
            use_mapping(fmap)
        if eng == 'open':
            if cfg['fontFamilies']:
                gone = [f for f in cfg['fontFamilies'] if not vp_fonts.installed_on_disk(f)]
                if gone and not args.allow_missing_fonts:
                    if not args.auto_fonts:
                        die('STOPPED: these fonts were not found on this computer:\n  %s\n\nInstall them, give me the font files, or pass --auto-fonts to use the closest free fonts.' % ', '.join(gone))
                    use_mapping(resolve_fonts(gone))
            import vp_open
            vp_open.build(cfg, args, sys.modules[__name__])
            return
        run_illustrator(args, cfg, None, src, before, out, work, base, stem, use_mapping)
    finally:
        for t_ in (tmp_svg, tmp_up):
            if t_ and os.path.exists(t_):
                os.remove(t_)


def run_illustrator(args, cfg, _unused, src, before, out, work, base, stem, use_mapping):
    for stale in glob.glob(os.path.join(work, 'build.json')):
        os.remove(stale)
    print('Working in Illustrator ... (large files can take a few minutes)')
    res = run_jsx('build', cfg, work)
    if 'FONTS NOT INSTALLED' in res and args.auto_fonts:
        fonts = [f.strip() for f in res.split('FONTS NOT INSTALLED:')[1].split(' (line')[0].split(',')]
        use_mapping(resolve_fonts(fonts))
        print('Trying again with the new fonts ...')
        res = run_jsx('build', cfg, work)
        if 'FONTS NOT INSTALLED' in res:
            die('The fonts were installed, but Illustrator has not noticed them yet.\nQuit Illustrator completely, open it again, and re-run the same command.')
    try:
        rep = json.load(open(os.path.join(work, 'build.json'), encoding='utf-8'))
    except Exception:
        rep = {'warnings': [], 'changes': {}, 'outputs': {}}
    if not res.startswith('OK'):
        msg = res.replace('ERROR ', '', 1)
        if 'FONTS NOT INSTALLED' in msg:
            fonts = msg.split('FONTS NOT INSTALLED:')[1].split(' (line')[0].strip()
            die('STOPPED: these fonts are not installed on this Mac:\n  %s\n\nIllustrator would swap them for another font and the print would not match the design.\n'
                'Install the fonts and run again, add --auto-fonts to use the closest free font (installed for you), or --allow-missing-fonts to print with the substitute.' % fonts)
        if 'OUTPUT EXISTS' in msg:
            die('STOPPED: %s\nPass --overwrite to replace it, or choose another --out folder.' % msg.split('OUTPUT EXISTS:')[1].split(' (line')[0].strip())
        die('Illustrator step failed: ' + msg)
    finish(args, cfg, rep, src, before, out, work, base)


def finish(args, cfg, rep, src, before, out, work, base):
    ai = rep['outputs'].get('ai')
    pdf_main = rep['outputs'].get('pdf')
    pdfs = sorted(glob.glob(os.path.join(out, base + '*_PRINT*.pdf'))) if pdf_main else []
    if pdf_main and not os.path.exists(pdf_main) and not pdfs:
        die('Illustrator said it saved the PDF but there is no file at ' + pdf_main)
    pdf = pdf_main if os.path.exists(pdf_main or '') else (pdfs[0] if pdfs else None)
    problems, notes = [], list(rep.get('warnings', []))

    # --- independent facts about the saved PDF
    facts = pdf_facts(pdf)
    ab = rep['artboardsFinal'][0]
    page = facts['trim'] or facts['media']
    tol = 0.6 * facts.get('user_unit', 1.0)
    page_ok = bool(page) and abs(page['w'] - ab['w']) < tol and abs(page['h'] - ab['h']) < tol
    if not page_ok:
        problems.append('PDF page is %s but the artboard is %s' % (
            ('%.1f x %.1f pt' % (page['w'], page['h'])) if page else 'unreadable', '%.1f x %.1f pt' % (ab['w'], ab['h'])))
    if facts['fonts']:
        problems.append('PDF still contains %d font(s) (text was not fully outlined)' % facts['fonts'])
    if facts['pages'] > 1 and len(rep['artboardsFinal']) == 1:
        problems.append('PDF has %d pages, expected 1' % facts['pages'])

    # --- independent render of the saved PDF vs Illustrator's render of the master
    render = os.path.join(work, 'verify', 'pdf_render.png')
    diff_pct, rendered = None, render_pdf(pdf, render)
    master_png = os.path.join(work, 'verify', 'master.png')
    if rendered and os.path.exists(master_png) and not cfg['bleed']:
        diff_pct, dimg = image_diff(master_png, render)
        dimg.point(lambda v: 255 if v > 48 else 0).save(os.path.join(work, 'verify', 'diff.png'))
        if diff_pct > 3.0:
            problems.append('PDF looks different from the editable master (%.1f%% of the picture differs). Open verify/diff.png.' % diff_pct)

    # --- preview image for the client / printer
    prev = None
    if rendered:
        prev = os.path.join(out, base + '_Preview.jpg')
        w, h = ab['w'], ab['h']
        space = 'CMYK' if cfg['cmyk'] else 'RGB'
        make_preview(render, prev, [
            '%s' % base.replace('-', ' '),
            'Finished size  %s' % fmt_wh(w, h),
            '%s  |  text outlined, strokes expanded, images embedded  |  %s' % (space, 'PDF/X-4' if facts['x4'] else 'print PDF')])

    # --- report
    ch, pr, bf, ms = rep['changes'], rep['print'], rep['before'], rep['master']
    print('\n=== RESULT ===')
    print('Finished size : %s' % fmt_wh(ab['w'], ab['h']))
    if abs(ch.get('scale', 1) - 1) > 1e-6:
        print('Scaled        : x%s%s' % (round(ch['scale'], 4), ' (artboard cropped to the artwork)' if ch.get('cropToArt') else ''))
    elif ch.get('cropToArt'):
        print('Artboard      : cropped to the artwork')
    print('Colour        : %s%s' % ('CMYK' if cfg['cmyk'] else 'left as ' + bf['colorSpace'], ' (converted from %s)' % bf['colorSpace'] if ch.get('cmykConverted') else ''))
    if cfg.get('recolor'):
        print('Brand colours : %s' % ', '.join('%s -> C%g M%g Y%g K%g (%d object%s)' % (c['hex'], *c['cmyk'], n, '' if n == 1 else 's') for c, n in zip(cfg['recolor'], ch.get('recolored', [0] * len(cfg['recolor'])))))
    print('Text          : %d frame(s) outlined in the PDF; %s in the .ai' % (ch.get('textOutlined', 0), 'kept live' if cfg['aiText'] == 'live' else 'outlined'))
    print('Strokes       : %d outlined/expanded, %d left live' % (max(0, bf['strokes'] - ch.get('strokesLeft', 0)), ch.get('strokesLeft', 0)))
    print('Images        : %d embedded (%d linked were pulled in)' % (len(pr['raster']), ch.get('linksEmbedded', 0)))
    if pr['raster']:
        low = min(r['ppi'] for r in pr['raster'])
        v_, want, why_ = resolve_target(args, ab['w'])
        # ppi is relative to the doc scale: effective ppi at final size
        print('                lowest effective resolution %d ppi at finished size (wanted %d for %s)' % (round(low), want, v_ or why_))
        if low < want * 0.9:
            f_ = want / low
            if low < want * 0.5:
                notes.append('Lowest picture is %d ppi; %s needs about %d. It will look soft or blocky up close.' % (round(low), v_ or 'this job', want))
            else:
                notes.append('Lowest picture is %d ppi against the %d wanted for %s: slightly soft up close.' % (round(low), want, v_ or 'this job'))
            if cfg.get('ext') == 'svg':
                notes.append('Fix: rebuild with --upscale-images (enlarges %.1fx).' % f_)
            else:
                notes.append('Fix: enlarge the original picture %.1fx (vecprint.py upscale PICTURE --factor %.1f), put it back in the file, rebuild.' % (f_, f_))
    if ch.get('largeCanvas'):
        notes.append('Built on Illustrator\'s Large Canvas at FULL SIZE (the PDF uses UserUnit 10). Opens at true size in Illustrator 2020+ and Acrobat; '
                     'some older printer software ignores UserUnit and shows it at 1/10, so tell the printer the finished size.')
    if ch.get('effectsRasterised'):
        print('Effects       : %d live effect(s) (shadows/blurs) turned into 300 ppi images' % ch['effectsRasterised'])
    if cfg['bleed']:
        notes.append('Bleed of %s was added to the PDF page box. It only helps if the artwork already extends past the artboard edge.' % fmt_len(cfg['bleed']))
    print('PDF check     : page %s | fonts %d | images %d | %s' % ('OK' if page_ok else 'WRONG', facts['fonts'], len(facts['images']),
          'PDF/X-4' if facts['x4'] else cfg['pdfPreset']))
    if diff_pct is not None:
        print('Render check  : saved PDF vs editable master differ in %.2f%% of pixels' % diff_pct)
    print('Source file   : %s' % ('unchanged' if sha(src) == before else 'CHANGED (this should never happen)'))
    print('\nFiles:')
    print('  ' + ai)
    for p in (pdfs or [pdf]):
        print('  ' + p)
    if prev:
        print('  ' + prev)
    for n in notes:
        print('NOTE: ' + n)
    for p in problems:
        print('PROBLEM: ' + p)
    json.dump({'result': rep, 'pdf': facts, 'diffPct': diff_pct, 'problems': problems}, open(os.path.join(work, 'summary.json'), 'w'), indent=1)
    if sha(src) != before:
        sys.exit(2)
    if problems:
        sys.exit(1)


def resolve_target(args, width_pt):
    """(viewing, ppi, why) from --viewing / --target-ppi, else guessed from the finished size"""
    ms = getattr(args, 'model_scale', None) or 1.0      # a 1:10 model is printed at 10x, so its pictures need 10x the ppi inside this file
    v = getattr(args, 'viewing', None)
    if not v and not getattr(args, 'target_ppi', None):
        v = vp_images.guess_viewing(width_pt * ms) if width_pt else None
    ppi, why = vp_images.target_ppi(v, getattr(args, 'target_ppi', None))
    if ms != 1:
        why += '; model at 1:%g so %d ppi in this file' % (ms, round(ppi * ms))
    return v, ppi * ms, why


def final_width_from_args(args, src_w_pt=None):
    if getattr(args, 'width', None):
        return length_pt(args.width)[0]
    if getattr(args, 'size', None):
        return size_pt(args.size)[0]
    if getattr(args, 'scale', None) and src_w_pt:
        return src_w_pt * args.scale
    return src_w_pt


def images_cmd(args):
    """report how sharp every picture will be at the finished size and what it would take to fix"""
    src = os.path.abspath(os.path.expanduser(args.file))
    ext = source_checks(src)
    if ext not in ('svg',):
        die('images works on SVG directly. For PDF/AI/EPS run: vecprint.py inspect FILE (it lists each picture\'s ppi at the current size;\n'
            'multiply by finished width / current width to get the ppi at the new size), or enlarge the originals with: vecprint.py upscale PICTURE ...')
    imgs, art_w = vp_images.audit_svg(src)
    fw = final_width_from_args(args, art_w)
    imgs, _ = vp_images.audit_svg(src, fw)
    v, ppi, why = resolve_target(args, fw)
    print('Finished width : %s    Picture sharpness wanted: %d ppi (%s%s)' % (fmt_len(fw), ppi, (v + ': ') if v else '', why))
    if not imgs:
        print('No raster pictures inside. Everything is vector: it stays sharp at any size.')
        return
    worst = 0
    for r in imgs:
        f = ppi / r['ppi'] if r['ppi'] else 1
        verdict = 'OK' if f <= 1.05 else ('needs %.1fx' % f)
        worst = max(worst, f)
        print('  %-18s %5d x %-5d px  placed %s wide  -> %5.0f ppi   %s' % (r['name'][:18], r['px'][0], r['px'][1], fmt_len(r['placed_in'] * 72), r['ppi'], verdict))
    if worst > 1.05:
        eng = 'Real-ESRGAN (AI)' if vp_images.find_esrgan() else 'smooth enlarger (Real-ESRGAN not installed)'
        print('\nFix: add --upscale-images to the build (uses the %s). Biggest enlargement: %.1fx%s.' % (eng, worst, ' (cannot add real detail beyond ~4x)' if worst > 4 else ''))
        if worst > vp_images.MAX_FACTOR:
            print('WARNING: %.1fx is more than the %.0fx limit. Ask for a bigger original of that picture.' % (worst, vp_images.MAX_FACTOR))
    else:
        print('\nAll pictures are sharp enough at this size.')


def upscale_cmd(args):
    src = os.path.abspath(os.path.expanduser(args.image))
    if not os.path.exists(src):
        die('File not found: ' + src)
    im = Image.open(src)
    if args.factor:
        factor = args.factor
        note = 'x%g as asked' % factor
    else:
        if not args.width and not args.height:
            die('Give a finished size (--width 4ft or --height 2m) or a --factor.')
        w_in = (length_pt(args.width)[0] if args.width else length_pt(args.height)[0] * im.width / im.height) / 72.0
        v, ppi, why = resolve_target(args, w_in * 72)
        have = im.width / w_in
        factor = max(1.0, ppi / have)
        note = '%d ppi now at %s wide, want %d ppi (%s)' % (have, fmt_len(w_in * 72), ppi, (v + ': ' if v else '') + why)
    print('%s: %d x %d px.  %s' % (os.path.basename(src), im.width, im.height, note))
    if factor <= 1.05:
        print('Already sharp enough, nothing to do.')
        return
    stem, e = os.path.splitext(src)
    dst = os.path.abspath(args.out) if args.out else '%s_x%g%s' % (stem, round(factor, 2), '.jpg' if e.lower() in ('.jpg', '.jpeg') else '.png')
    if os.path.exists(dst) and not args.overwrite:
        die('%s already exists (add --overwrite).' % dst)
    r = vp_images.upscale_file(src, dst, factor, args.engine)
    print('Enlarged x%.2f with the %s enlarger -> %d x %d px' % (r['factor'], r['engine'], r['size'][0], r['size'][1]))
    if r['factor'] + 1e-6 < factor:
        print('NOTE: capped at x%.2f (size/memory limit); the picture will be about %d ppi.' % (r['factor'], (im.width * r['factor']) / (w_in) if not args.factor else 0))
    if r['engine'] == 'smooth':
        print('NOTE: the smooth enlarger makes edges clean, it cannot add detail. For photos, install the AI one:  vecprint.py setup --upscaler --yes')
    print(dst)


def fonts_cmd(args):
    if args.action == 'suggest':
        repl, why = vp_fonts.suggest(args.value, args.style)
        print('%s' % (('%s  -  %s' % (repl, why)) if repl else why))
    elif args.action == 'install':
        try:
            vp_fonts.install(args.value)
        except vp_fonts.FontError as e:
            die(str(e))
    elif args.action == 'install-file':
        vp_fonts.install_file(os.path.abspath(os.path.expanduser(args.value)))
    else:
        path = os.path.abspath(os.path.expanduser(args.value))
        fams = svg_font_families(path)
        if not fams:
            print('No named fonts found in this file (or it is not an SVG).')
        for fam in fams:
            ok = vp_fonts.installed_on_disk(fam)
            print('%-28s %s' % (fam, 'found' if ok else 'NOT FOUND on disk (Adobe cloud fonts may still be available)'))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    i = sub.add_parser('inspect', help='report what is in the file, change nothing')
    i.add_argument('file')
    i.add_argument('--work')
    i.add_argument('--page', type=int, default=1, help='PDF page to open')
    b = sub.add_parser('build', help='make the editable .ai and the print PDF')
    b.add_argument('file')
    b.add_argument('--work', help='scratch folder for renders and logs')
    b.add_argument('--out', help='output folder (default: "<name> - Print Files" next to the source)')
    b.add_argument('--name', help='base file name (default: source name)')
    b.add_argument('--width', help='finished width, height follows: 4ft, 24in, 600mm')
    b.add_argument('--height', help='finished height, width follows')
    b.add_argument('--size', help='exact finished page, artwork fitted and centred: 24x36in, 600x900mm')
    b.add_argument('--scale', type=float, help='multiply everything by this (a drawing at 1 in = 1 ft needs 12)')
    b.add_argument('--crop-to-art', action='store_true', help='make the artboard fit the painted artwork')
    b.add_argument('--pad', help='space around the artwork with --crop-to-art, e.g. 5mm')
    b.add_argument('--bleed', help='PDF bleed, e.g. 3mm (art must already extend that far)')
    b.add_argument('--unit', choices=['in', 'ft', 'mm', 'cm', 'm'], help='unit used in file names (default: the unit you gave the size in)')
    b.add_argument('--keep-rgb', action='store_true', help='do not convert to CMYK')
    b.add_argument('--ai-text', choices=['live', 'outline'], default='live', help='text in the editable .ai (default live)')
    b.add_argument('--keep-strokes', action='store_true', help='do not outline strokes in the PDF')
    b.add_argument('--pdf-preset', default='x4', help='x4 (default), hq, press, x1a, or a full preset name')
    b.add_argument('--downsample', action='store_true', help='let the PDF preset downsample large images (default: never)')
    b.add_argument('--ai-compat', type=int, help='save the .ai for an older Illustrator (e.g. 24 = 2020)')
    b.add_argument('--page', type=int, default=1, help='PDF page to open')
    b.add_argument('--overwrite', action='store_true', help='replace existing output files')
    b.add_argument('--allow-missing-fonts', action='store_true', help='go ahead even if SVG fonts are not installed')
    b.add_argument('--auto-fonts', action='store_true', help='download and install the closest free font for any missing one, then use it')
    b.add_argument('--font-map', action='append', help='swap a font: "Gotham=Montserrat" (repeatable)')
    b.add_argument('--recolor', action='append', help='exact brand colour: "#E31B23=0,100,100,0" (hex = C,M,Y,K %%). Repeatable; Illustrator only')
    b.add_argument('--engine', choices=['auto', 'illustrator', 'open'], default='auto', help='illustrator, or open (Inkscape + Ghostscript); default picks what is installed')
    b.add_argument('--upscale-images', action='store_true', help='SVG only: enlarge embedded pictures until they reach the target ppi at the finished size')
    b.add_argument('--viewing', choices=list(vp_images.VIEWING), help='how close people stand: sets the sharpness wanted (default: guessed from the size)')
    b.add_argument('--model-scale', type=float, help='this file is a 1:N model that the printer enlarges N times (only if the printer asks for a scaled file)')
    b.add_argument('--target-ppi', type=float, help='sharpness wanted in pixels per inch (overrides --viewing)')
    b.add_argument('--upscaler', choices=['auto', 'esrgan', 'smooth'], default='auto', help='picture enlarger (default: Real-ESRGAN if installed, else smooth)')
    im_ = sub.add_parser('images', help='how sharp will each picture inside an SVG be at the finished size?')
    im_.add_argument('file')
    im_.add_argument('--width')
    im_.add_argument('--size')
    im_.add_argument('--scale', type=float)
    im_.add_argument('--viewing', choices=list(vp_images.VIEWING))
    im_.add_argument('--target-ppi', type=float)
    im_.add_argument('--model-scale', type=float)
    u_ = sub.add_parser('upscale', help='enlarge a PNG/JPG to the sharpness a finished size needs')
    u_.add_argument('image')
    u_.add_argument('--width', help='finished width of this picture, e.g. 4ft')
    u_.add_argument('--height')
    u_.add_argument('--factor', type=float, help='or just enlarge by this much')
    u_.add_argument('--viewing', choices=list(vp_images.VIEWING))
    u_.add_argument('--target-ppi', type=float)
    u_.add_argument('--engine', choices=['auto', 'esrgan', 'smooth'], default='auto')
    u_.add_argument('--out')
    u_.add_argument('--overwrite', action='store_true')
    sub.add_parser('doctor', help='show what is installed and which print engine will be used')
    st = sub.add_parser('setup', help='install what is missing (only after the user agrees)')
    st.add_argument('--yes', action='store_true', help='really install (without it, only lists what would be installed)')
    st.add_argument('--upscaler', action='store_true', help='also download the Real-ESRGAN picture enlarger (about 50 MB)')
    st.add_argument('--open-engine', action='store_true', help='also install Inkscape + Ghostscript even though Illustrator is present')
    t = sub.add_parser('trace', help='turn a PNG/JPG logo, icon or illustration into an SVG')
    t.add_argument('image')
    t.add_argument('--mode', choices=list(vp_trace.MODES), default='logo')
    t.add_argument('--out')
    t.add_argument('--keep-background', action='store_true', help='keep the white page-coloured background shape')
    f = sub.add_parser('fonts', help='find / install fonts')
    f.add_argument('action', choices=['suggest', 'install', 'install-file', 'check'])
    f.add_argument('value', help='font name, font file, or SVG file (for check)')
    f.add_argument('--style', help='sans, serif, slab, rounded, script, handwriting, display, condensed, mono, elegant, playful, bold')
    args = ap.parse_args()
    if args.cmd == 'doctor':
        vp_setup.doctor()
    elif args.cmd == 'setup':
        vp_setup.setup(args.yes, True if args.open_engine else None)
        if args.upscaler:
            if vp_images.find_esrgan():
                print('Real-ESRGAN is already installed.')
            elif not args.yes:
                print('Would download Real-ESRGAN (about 50 MB, official release from github.com/xinntao/Real-ESRGAN). Add --yes to do it.')
            else:
                print('Installed:', vp_images.install_esrgan())
    elif args.cmd == 'trace':
        vp_trace.trace(os.path.abspath(os.path.expanduser(args.image)), args.out, args.mode, keep_background=args.keep_background)
    elif args.cmd == 'fonts':
        fonts_cmd(args)
    elif args.cmd == 'images':
        images_cmd(args)
    elif args.cmd == 'upscale':
        upscale_cmd(args)
    else:
        {'inspect': inspect, 'build': build}[args.cmd](args)


if __name__ == '__main__':
    main()
