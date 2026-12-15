"""Raster (PNG/JPG/...) -> SVG with VTracer, tuned per kind of artwork. Runs offline on any laptop."""
import os, sys, tempfile

# kind -> (what it is, vtracer settings)
MODES = {
    'logo': ('flat logo, few colours', dict(clustering='color-cluster', hierarchical='stacked', mode='spline', filter_speckle=8, color_precision=5,
                                              layer_difference=24, corner_threshold=60, length_threshold=4.0, splice_threshold=45, path_precision=3)),
    'icon': ('single-colour icon / line art', dict(clustering='bw', hierarchical='stacked', mode='spline', filter_speckle=4, color_precision=6,
                                                  layer_difference=16, corner_threshold=60, length_threshold=4.0, splice_threshold=45, path_precision=3)),
    'illustration': ('flat illustration, several colours', dict(clustering='color-cluster', hierarchical='stacked', mode='spline', filter_speckle=4, color_precision=7,
                                                               layer_difference=12, corner_threshold=60, length_threshold=4.0, splice_threshold=45, path_precision=3)),
    'detailed': ('detailed artwork, many colours (larger file)', dict(clustering='color-cluster', hierarchical='stacked', mode='spline', filter_speckle=2, color_precision=8,
                                                                    layer_difference=6, corner_threshold=60, length_threshold=3.5, splice_threshold=45, path_precision=3)),
}


def trace(image, out_svg=None, mode='logo', min_side=1600, keep_background=False):
    try:
        import vtracer
    except ImportError:
        sys.exit('VTracer is not installed. Run: vecprint.py setup --yes')
    from PIL import Image
    if mode not in MODES:
        sys.exit('mode must be one of: ' + ', '.join(MODES))
    out_svg = out_svg or os.path.splitext(image)[0] + '_traced.svg'
    im = Image.open(image)
    note = []
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
        note.append('transparent background flattened onto white')
    im = im.convert('RGB')
    w, h = im.size
    if max(w, h) < min_side:                      # small images trace badly; enlarge first
        f = min_side / max(w, h)
        im = im.resize((round(w * f), round(h * f)), Image.LANCZOS)
        note.append('enlarged %.1fx before tracing' % f)
    if min(w, h) < 300:
        note.append('source is only %dx%d px: edges will be rough. Ask for a bigger or original file.' % (w, h))
    tmp = tempfile.NamedTemporaryFile(suffix='.png', delete=False)
    tmp.close()
    im.save(tmp.name)
    kw = dict(MODES[mode][1])
    if hasattr(vtracer, 'Config'):                       # vtracer 1.x
        vtracer.convert_file(tmp.name, out_svg, vtracer.Config(**kw))
    else:                                                # vtracer 0.6.x
        kw['colormode'] = 'binary' if kw.pop('clustering') == 'bw' else 'color'
        vtracer.convert_image_to_svg_py(tmp.name, out_svg, **kw)
    os.unlink(tmp.name)
    if not keep_background:
        import re
        svg = open(out_svg, encoding='utf-8').read()
        m = re.search(r'<path d="M0,0[^"]*"\s+fill="(#[0-9A-Fa-f]{6})"[^>]*/>\s*', svg)
        if m:
            c = m.group(1).lstrip('#')
            if all(int(c[i:i + 2], 16) >= 240 for i in (0, 2, 4)):      # a near-white shape starting at the corner = the page, not the design
                open(out_svg, 'w', encoding='utf-8').write(svg.replace(m.group(0), '', 1))
                note.append('white background removed (use --keep-background to keep it)')
    size = os.path.getsize(out_svg)
    paths = open(out_svg, encoding='utf-8').read().count('<path')
    print('Traced "%s" as %s -> %s' % (os.path.basename(image), MODES[mode][0], out_svg))
    print('  %d shapes, %d KB%s' % (paths, size // 1024, ('; ' + '; '.join(note)) if note else ''))
    if paths > 4000:
        print('  NOTE: very many shapes. Try --mode logo or a cleaner source image.')
    return out_svg
