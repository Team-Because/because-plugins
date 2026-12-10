"""Find the closest free font and install it so Illustrator / Inkscape can use it. Fonts come from Google Fonts (open licences: OFL/Apache/UFL)."""
import json, os, platform, re, subprocess, sys, urllib.request, urllib.error

SYS = platform.system()

# Commercial / system fonts -> closest free Google Font. Lower-case keys.
CLOSEST = {
    'helvetica': 'Inter', 'helvetica neue': 'Inter', 'arial': 'Arimo', 'arial black': 'Archivo Black', 'arial narrow': 'Arimo',
    'calibri': 'Carlito', 'cambria': 'Caladea', 'times new roman': 'Tinos', 'times': 'Tinos', 'georgia': 'Gelasio', 'verdana': 'DejaVu Sans',
    'tahoma': 'Noto Sans', 'trebuchet ms': 'Fira Sans', 'courier new': 'Cousine', 'courier': 'Courier Prime', 'comic sans ms': 'Comic Neue',
    'impact': 'Anton', 'palatino': 'EB Garamond', 'garamond': 'EB Garamond', 'baskerville': 'Libre Baskerville', 'bodoni': 'Bodoni Moda',
    'didot': 'Playfair Display', 'futura': 'Jost', 'gotham': 'Montserrat', 'gotham rounded': 'Nunito', 'proxima nova': 'Montserrat',
    'avenir': 'Nunito Sans', 'avenir next': 'Nunito Sans', 'gill sans': 'Lato', 'optima': 'Marcellus', 'frutiger': 'Open Sans',
    'myriad pro': 'Source Sans 3', 'myriad': 'Source Sans 3', 'segoe ui': 'Open Sans', 'san francisco': 'Inter', 'sf pro': 'Inter',
    'roboto': 'Roboto', 'din': 'Barlow', 'din pro': 'Barlow', 'akzidenz-grotesk': 'Inter', 'univers': 'Inter', 'museo': 'Cabin',
    'museo sans': 'Cabin', 'brandon grotesque': 'Josefin Sans', 'brandon': 'Josefin Sans', 'montserrat': 'Montserrat',
    'bebas neue': 'Bebas Neue', 'bebas': 'Bebas Neue', 'oswald': 'Oswald', 'lobster': 'Lobster', 'pacifico': 'Pacifico',
    'brush script': 'Kaushan Script', 'edwardian script': 'Great Vibes', 'lucida handwriting': 'Dancing Script', 'papyrus': 'Cinzel',
    'rockwell': 'Roboto Slab', 'clarendon': 'Alfa Slab One', 'cooper black': 'Chonburi', 'trajan': 'Cinzel', 'copperplate': 'Cinzel',
    'minion': 'Crimson Pro', 'minion pro': 'Crimson Pro', 'caslon': 'Libre Caslon Text', 'sabon': 'Cormorant Garamond',
    'poppins': 'Poppins', 'nunito': 'Nunito', 'open sans': 'Open Sans', 'lato': 'Lato',
}
# Generic style -> sensible free font, used when a name is unknown and the user says what it looks like.
BY_STYLE = {'sans': 'Inter', 'serif': 'Merriweather', 'slab': 'Roboto Slab', 'rounded': 'Nunito', 'script': 'Dancing Script',
            'handwriting': 'Caveat', 'display': 'Bebas Neue', 'condensed': 'Oswald', 'mono': 'Roboto Mono', 'elegant': 'Playfair Display',
            'playful': 'Baloo 2', 'bold': 'Archivo Black'}


class FontError(Exception):
    pass


def user_font_dir():
    if SYS == 'Darwin':
        return os.path.expanduser('~/Library/Fonts')
    if SYS == 'Windows':
        return os.path.join(os.environ.get('LOCALAPPDATA', os.path.expanduser('~')), 'Microsoft', 'Windows', 'Fonts')
    return os.path.expanduser('~/.local/share/fonts')


def system_font_dirs():
    if SYS == 'Darwin':
        return ['/System/Library/Fonts', '/Library/Fonts', os.path.expanduser('~/Library/Fonts')]
    if SYS == 'Windows':
        return [os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts'), user_font_dir()]
    return ['/usr/share/fonts', '/usr/local/share/fonts', os.path.expanduser('~/.local/share/fonts')]


def norm(s):
    return re.sub(r'[^a-z0-9]', '', s.lower())


STYLE_WORDS = ['regular', 'bold', 'italic', 'oblique', 'light', 'medium', 'semibold', 'demibold', 'extrabold', 'ultrabold', 'black', 'heavy',
               'thin', 'extralight', 'ultralight', 'book', 'roman', 'normal', 'variable', 'vf', 'wght', 'wdth', 'opsz', 'ital', 'mt', 'std', 'pro']


def _is_same_family(file_norm, key):
    """'montserratbolditalic' is Montserrat; 'gothamxlight' or 'gothamcondensedbook' are other families."""
    if not file_norm.startswith(key):
        return False
    rest = file_norm[len(key):]
    changed = True
    while rest and changed:
        changed = False
        for w in STYLE_WORDS:
            if rest.startswith(w):
                rest = rest[len(w):]
                changed = True
    return rest == ''


def installed_on_disk(family):
    """Rough check by file name. Adobe cloud fonts are not files on disk, so 'False' means 'not found', not 'definitely missing'."""
    key = norm(family)
    for root in system_font_dirs():
        for dp, _, files in os.walk(root):
            for f in files:
                if f.lower().endswith(('.ttf', '.otf', '.ttc', '.otc')) and _is_same_family(norm(os.path.splitext(f)[0]), key):
                    return True
    return False


def suggest(name, style=None):
    k = name.lower().strip()
    if k in CLOSEST:
        return CLOSEST[k], 'closest free match for "%s"' % name
    for key, val in CLOSEST.items():
        if key in k or k in key:
            return val, 'closest free match for "%s" (via %s)' % (name, key)
    if style and style.lower() in BY_STYLE:
        return BY_STYLE[style.lower()], 'a %s font, since "%s" is unknown' % (style, name)
    return None, 'no known match for "%s"; ask what it looks like (sans, serif, script, rounded, display...)' % name


def _get(url, binary=False):
    req = urllib.request.Request(url, headers={'User-Agent': 'vector-to-print'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    return data if binary else json.loads(data.decode('utf-8'))


def download_family(family, dest):
    slug = norm(family)
    files = []
    for lic in ('ofl', 'apache', 'ufl'):
        try:
            listing = _get('https://api.github.com/repos/google/fonts/contents/%s/%s' % (lic, slug))
        except urllib.error.HTTPError:
            continue
        files = [x for x in listing if x['name'].lower().endswith(('.ttf', '.otf'))]
        if files:
            break
    if not files:
        return []
    os.makedirs(dest, exist_ok=True)
    out = []
    for x in files:
        path = os.path.join(dest, x['name'])
        open(path, 'wb').write(_get(x['download_url'], binary=True))
        out.append(path)
    return out


def register_windows(path):
    try:
        import winreg
        name = os.path.splitext(os.path.basename(path))[0] + ' (TrueType)'
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Software\Microsoft\Windows NT\CurrentVersion\Fonts', 0, winreg.KEY_SET_VALUE) as k:
            winreg.SetValueEx(k, name, 0, winreg.REG_SZ, path)
    except Exception as e:
        print('  could not register %s: %s' % (os.path.basename(path), e))


def install(family, dry_run=False):
    """Download a Google Font and put it in the user's font folder. Returns list of installed files."""
    dest = user_font_dir()
    if dry_run:
        print('Would download "%s" from Google Fonts into %s' % (family, dest))
        return []
    try:
        files = download_family(family, dest)
    except Exception as e:
        raise FontError('Could not reach Google Fonts (%s). Check the internet connection, or ask for the font file.' % e)
    if not files:
        raise FontError('"%s" was not found in Google Fonts. Ask the user for the font file, or pick another match.' % family)
    if SYS == 'Windows':
        for f in files:
            register_windows(f)
    if SYS == 'Linux':
        subprocess.run(['fc-cache', '-f'], capture_output=True)
    print('Installed %d file(s) of "%s" into %s' % (len(files), family, dest))
    print('NOTE: if Illustrator or Inkscape is already open, restart it so it sees the new font.')
    return files


def install_file(path):
    """Install a font file the user supplied (.ttf/.otf)."""
    if not os.path.isfile(path) or not path.lower().endswith(('.ttf', '.otf', '.ttc')):
        sys.exit('Not a font file: ' + path)
    dest = user_font_dir()
    os.makedirs(dest, exist_ok=True)
    import shutil
    target = os.path.join(dest, os.path.basename(path))
    shutil.copyfile(path, target)
    if SYS == 'Windows':
        register_windows(target)
    print('Installed ' + target)
    return target
