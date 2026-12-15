"""Print engine without Adobe: Inkscape (outline text/strokes, export PDF) + Ghostscript (CMYK). Works on macOS and Windows.

What it can do:  size, text outlined, strokes outlined, images embedded, CMYK PDF, preview.
What it cannot: bleed, brand-colour swaps, PDF/X-4 labelling, live-effect expansion beyond what Inkscape does.
"""
import os, re, shutil, subprocess, sys, tempfile

import vp_setup

UNIT_PT = {'': 1.0, 'px': 1.0, 'pt': 1.0, 'in': 72.0, 'mm': 72 / 25.4, 'cm': 72 / 2.54, 'm': 7200 / 2.54, 'ft': 864.0, 'pc': 12.0}


def run(cmd, what):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit('%s failed:\n%s' % (what, (p.stderr or p.stdout).strip()[-1500:]))
    return p


def _num(s):
    m = re.fullmatch(r'\s*([0-9]*\.?[0-9]+)\s*([a-z%]*)\s*', s or '')
    return (float(m.group(1)), m.group(2)) if m else (None, None)


def native_size_pt(svg_text):
    """Size of the SVG in points. Unit-less / px values count 1 px = 1 pt, the same way Illustrator opens them."""
    root = re.search(r'<svg\b[^>]*>', svg_text, re.S).group(0)
    attr = lambda n: (re.search(r'\b' + n + r'\s*=\s*"([^"]*)"', root) or [None, None])[1]
    w, wu = _num(attr('width'))
    h, hu = _num(attr('height'))
    vb = attr('viewBox')
    vbn = [float(x) for x in re.split(r'[ ,]+', vb.strip())] if vb else None
    if w is None or wu == '%':
        w, wu = (vbn[2], 'px') if vbn else (None, None)
    if h is None or hu == '%':
        h, hu = (vbn[3], 'px') if vbn else (None, None)
    if w is None or h is None:
        sys.exit('This SVG has no size (no width/height or viewBox).')
    return w * UNIT_PT.get(wu, 1.0), h * UNIT_PT.get(hu, 1.0), vbn


def resize_svg(src, dst, w_pt, h_pt, vbn):
    t = open(src, encoding='utf-8').read()
    root = re.search(r'<svg\b[^>]*>', t, re.S).group(0)
    new = re.sub(r'\s(width|height)\s*=\s*"[^"]*"', '', root)
    extra = ''
    if 'viewBox' not in new:
        nat_w, nat_h, _ = native_size_pt(t)
        extra += ' viewBox="0 0 %g %g"' % (nat_w, nat_h)
    new = new[:-1].rstrip('/') + ' width="%gpt" height="%gpt"%s preserveAspectRatio="xMidYMid meet">' % (w_pt, h_pt, extra)
    if root.endswith('/>'):
        new = new[:-1] + '/>'
    open(dst, 'w', encoding='utf-8').write(t.replace(root, new, 1))


def build(cfg, args, helpers):
    d = vp_setup.detect()
    ink, gs = d['inkscape'], d['ghostscript']
    if not ink:
        sys.exit('Inkscape is needed when Illustrator is not installed. Run: vecprint.py setup --yes')
    if cfg['bleed']:
        sys.exit('Bleed needs Illustrator. Ask the printer whether they can add it, or extend the background in the design.')
    if args.recolor:
        sys.exit('Brand-colour swaps need Illustrator in this version. Edit the colours in the SVG first.')
    work, out, base = cfg['work'], cfg['outDir'], cfg['base']
    src, ext = cfg['source'], cfg['ext']
    notes = []

    # 1. get an SVG to work from
    svg = src
    if ext in ('pdf', 'ai', 'eps'):
        pdf_in = src
        if ext == 'eps':
            if not gs:
                sys.exit('Ghostscript is needed to read EPS. Run: vecprint.py setup --yes')
            pdf_in = os.path.join(work, 'eps_as.pdf')
            run([gs, '-q', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-sDEVICE=pdfwrite', '-o', pdf_in, src], 'EPS conversion')
        svg = os.path.join(work, 'converted.svg')
        run([ink, pdf_in, '--export-type=svg', '--export-filename=' + svg], 'Reading the file in Inkscape')
        notes.append('PDF/AI/EPS were converted to SVG first; check the preview for anything that changed.')
    t = open(svg, encoding='utf-8', errors='ignore').read()
    if ext in ('svg', 'svgz') and src.lower().endswith('svgz'):
        sys.exit('Unzip the .svgz to .svg first.')
    nat_w, nat_h, vbn = native_size_pt(t)

    # 2. decide the finished size
    ref_w, ref_h = nat_w, nat_h
    if cfg.get('cropToArt'):
        cropped = os.path.join(work, 'cropped.svg')
        run([ink, '--actions=fit-canvas-to-drawing;export-type:svg;export-filename:%s;export-do' % cropped, svg], 'Cropping to artwork')
        svg = cropped
        t = open(svg, encoding='utf-8', errors='ignore').read()
        ref_w, ref_h, vbn = native_size_pt(t)
    W, H = ref_w, ref_h
    if cfg.get('scale'):
        W, H = ref_w * cfg['scale'], ref_h * cfg['scale']
    elif cfg.get('width') and cfg.get('height'):
        W, H = cfg['width'], cfg['height']
    elif cfg.get('width'):
        W, H = cfg['width'], ref_h * cfg['width'] / ref_w
    elif cfg.get('height'):
        W, H = ref_w * cfg['height'] / ref_h, cfg['height']
    sized = os.path.join(work, 'sized.svg')
    resize_svg(svg, sized, W, H, vbn)

    # 3. names
    U = {'in': 72.0, 'ft': 864.0, 'mm': 72 / 25.4, 'cm': 72 / 2.54, 'm': 7200 / 2.54, 'pt': 1.0}
    num = lambda v: ('%.2f' % v).rstrip('0').rstrip('.')
    tag = '_%sx%s%s' % (num(W / U[cfg['unit']]), num(H / U[cfg['unit']]), cfg['unit'])
    ai_path = os.path.join(out, base + '_Editable.ai')
    svg_path = os.path.join(out, base + '_Editable.svg')
    pdf_path = os.path.join(out, base + tag + '_PRINT.pdf')
    for p in (ai_path, svg_path, pdf_path):
        if os.path.exists(p) and not cfg['overwrite']:
            sys.exit('STOPPED: %s already exists. Pass --overwrite to replace it, or choose another --out folder.' % p)

    # 4. editable files: live text, nothing outlined
    live_pdf = os.path.join(work, 'live.pdf')
    run([ink, sized, '--export-type=pdf', '--export-area-page', '--export-filename=' + live_pdf, '--export-pdf-version=1.5'], 'Making the editable file')
    shutil.copyfile(live_pdf, ai_path)
    shutil.copyfile(sized, svg_path)

    # 5. print PDF: text -> outlines, strokes -> shapes
    flat = os.path.join(work, 'flat.pdf')
    acts = 'select-all:all;object-stroke-to-path;export-type:pdf;export-text-to-path;export-area-page;export-pdf-version:1.5;export-filename:%s;export-do' % flat
    if cfg['keepStrokes']:
        acts = acts.replace('object-stroke-to-path;', '')
    run([ink, '--actions=' + acts, sized], 'Making the print PDF')

    # 6. CMYK
    if cfg['cmyk']:
        if not gs:
            notes.append('Ghostscript is not installed, so the PDF stays RGB. Run: vecprint.py setup --yes')
            shutil.copyfile(flat, pdf_path)
            space = 'RGB'
        else:
            run([gs, '-q', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-sColorConversionStrategy=CMYK', '-sProcessColorModel=DeviceCMYK',
                 '-dPDFSETTINGS=/prepress', '-dEmbedAllFonts=true', '-dAutoRotatePages=/None', '-o', pdf_path, flat], 'CMYK conversion')
            space = 'CMYK'
    else:
        shutil.copyfile(flat, pdf_path)
        space = 'RGB'

    # 7. checks, independent of Inkscape's PDF writer: render the SVG, render the PDF, compare
    V = helpers
    facts = V.pdf_facts(pdf_path)
    page = facts['trim'] or facts['media']
    page_ok = bool(page) and abs(page['w'] - W) < 1.0 and abs(page['h'] - H) < 1.0
    problems = []
    if not page_ok:
        problems.append('PDF page is %s but the finished size is %.1f x %.1f pt' % (('%.1f x %.1f pt' % (page['w'], page['h'])) if page else 'unreadable', W, H))
    if facts['fonts']:
        problems.append('PDF still contains %d font(s) (text was not fully outlined)' % facts['fonts'])
    ref_png = os.path.join(work, 'verify', 'svg_render.png')
    pdf_png = os.path.join(work, 'verify', 'pdf_render.png')
    run([ink, sized, '--export-type=png', '--export-filename=' + ref_png, '--export-width=1600', '--export-background=white', '--export-background-opacity=1'], 'Rendering the design')
    rendered = V.render_pdf(pdf_path, pdf_png)
    diff = None
    if rendered:
        diff, dimg = V.image_diff(ref_png, pdf_png)
        dimg.point(lambda v: 255 if v > 48 else 0).save(os.path.join(work, 'verify', 'diff.png'))
        if diff > 3.0:
            problems.append('PDF looks different from the design (%.1f%% of the picture). Open verify/diff.png.' % diff)
    else:
        notes.append('Could not render the PDF to check it (install Ghostscript). The numbers above are the only check.')
    prev = None
    if rendered:
        prev = os.path.join(out, base + '_Preview.jpg')
        V.make_preview(pdf_png, prev, [base.replace('-', ' '), 'Finished size  %s' % V.fmt_wh(W, H),
                                       '%s  |  text outlined, strokes expanded, images embedded  |  made without Illustrator' % space])

    print('\n=== RESULT (free engine: Inkscape + Ghostscript) ===')
    print('Finished size : %s' % V.fmt_wh(W, H))
    print('Colour        : %s' % space)
    print('PDF check     : page %s | fonts %d | images %d' % ('OK' if page_ok else 'WRONG', facts['fonts'], len(facts['images'])))
    if diff is not None:
        print('Render check  : PDF vs design differ in %.2f%% of pixels' % diff)
    print('\nFiles:')
    for p in (ai_path, svg_path, pdf_path, prev):
        if p:
            print('  ' + p)
    notes.append('The ".ai" here is a PDF-based file made without Adobe software. Illustrator opens it and keeps shapes editable; text stays live only if its font is installed. The _Editable.svg is the cleanest editable copy.')
    for n in notes:
        print('NOTE: ' + n)
    for p in problems:
        print('PROBLEM: ' + p)
    if problems:
        sys.exit(1)
