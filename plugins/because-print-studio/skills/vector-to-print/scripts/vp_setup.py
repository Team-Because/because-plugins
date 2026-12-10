"""Find what is installed and install what is missing (only when asked to). Works on macOS and Windows; Linux is best-effort."""
import glob, os, platform, shutil, subprocess, sys

SYS = platform.system()          # Darwin / Windows / Linux


def _first(paths):
    for p in paths:
        hits = glob.glob(p)
        if hits:
            return sorted(hits)[-1]
    return None


def find_illustrator():
    if SYS == 'Darwin':
        return _first(['/Applications/Adobe Illustrator*/Adobe Illustrator*.app'])
    if SYS == 'Windows':
        pf = [os.environ.get('ProgramFiles', r'C:\Program Files'), os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)')]
        return _first([os.path.join(p, 'Adobe', 'Adobe Illustrator*', 'Support Files', 'Contents', 'Windows', 'Illustrator.exe') for p in pf])
    return None


def find_inkscape():
    w = shutil.which('inkscape')
    if w:
        return w
    if SYS == 'Darwin':
        return _first(['/Applications/Inkscape.app/Contents/MacOS/inkscape'])
    if SYS == 'Windows':
        pf = [os.environ.get('ProgramFiles', r'C:\Program Files'), os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)')]
        return _first([os.path.join(p, 'Inkscape', 'bin', 'inkscape.com') for p in pf])
    return None


def find_gs():
    for n in ('gs', 'gswin64c', 'gswin32c'):
        w = shutil.which(n)
        if w:
            return w
    if SYS == 'Darwin':
        return _first(['/opt/homebrew/bin/gs', '/usr/local/bin/gs'])
    if SYS == 'Windows':
        return _first([r'C:\Program Files\gs\gs*\bin\gswin64c.exe'])
    return None


def have_module(name):
    try:
        __import__(name)
        return True
    except Exception:
        return False


def detect():
    return {
        'os': {'Darwin': 'macOS', 'Windows': 'Windows'}.get(SYS, SYS),
        'python': sys.version.split()[0],
        'illustrator': find_illustrator(),
        'inkscape': find_inkscape(),
        'ghostscript': find_gs(),
        'pillow': have_module('PIL'),
        'vtracer': have_module('vtracer'),
        'brew': shutil.which('brew') if SYS == 'Darwin' else None,
        'winget': shutil.which('winget') if SYS == 'Windows' else None,
    }


def engine(d=None):
    d = d or detect()
    if d['illustrator']:
        return 'illustrator'
    if d['inkscape']:
        return 'open'
    return None


def doctor():
    d = detect()
    ok = lambda v: 'yes' if v else 'NO'
    print('Computer      : %s (Python %s)' % (d['os'], d['python']))
    print('Illustrator   : %s' % (d['illustrator'] or 'not found'))
    print('Inkscape      : %s' % (d['inkscape'] or 'not found'))
    print('Ghostscript   : %s' % (d['ghostscript'] or 'not found'))
    print('Pillow        : %s   (needed for previews and image checks)' % ok(d['pillow']))
    print('VTracer       : %s   (turns PNG/JPG logos and icons into vectors)' % ok(d['vtracer']))
    try:
        import vp_images
        print('Image upscaler: %s' % ('Real-ESRGAN (AI) ' + vp_images.find_esrgan() if vp_images.find_esrgan() else 'smooth enlarger only (install the AI one: vecprint.py setup --upscaler --yes)'))
    except Exception:
        pass
    print()
    e = engine(d)
    if e == 'illustrator':
        print('Print engine  : Illustrator (best quality; true editable .ai)')
    elif e == 'open':
        print('Print engine  : Inkscape + Ghostscript (free). The .ai is a PDF-based file that Illustrator opens.')
    else:
        print('Print engine  : NONE yet. Install Illustrator, or run: vecprint.py setup --yes  (installs free Inkscape + Ghostscript)')
    missing = setup_plan(d)
    if missing:
        print('\nCan be installed for you: ' + ', '.join(m[0] for m in missing))
    return d


def setup_plan(d, want_open_engine=None):
    """List of (name, command list) for everything missing. The open engine is only planned when there is no Illustrator."""
    plan = []
    pipu = [sys.executable, '-m', 'pip', 'install', '--user', '--quiet']
    if not d['pillow']:
        plan.append(('Pillow', pipu + ['pillow']))
    if not d['vtracer']:
        plan.append(('VTracer', pipu + ['vtracer']))
    need_open = (not d['illustrator']) if want_open_engine is None else want_open_engine
    if need_open:
        if SYS == 'Darwin' and d['brew']:
            if not d['inkscape']:
                plan.append(('Inkscape', [d['brew'], 'install', '--cask', 'inkscape']))
            if not d['ghostscript']:
                plan.append(('Ghostscript', [d['brew'], 'install', 'ghostscript']))
        elif SYS == 'Windows' and d['winget']:
            if not d['inkscape']:
                plan.append(('Inkscape', [d['winget'], 'install', '-e', '--id', 'Inkscape.Inkscape', '--accept-source-agreements', '--accept-package-agreements']))
            if not d['ghostscript']:
                plan.append(('Ghostscript', [d['winget'], 'install', '-e', '--id', 'ArtifexSoftware.GhostScript', '--accept-source-agreements', '--accept-package-agreements']))
        elif not d['inkscape']:
            plan.append(('Inkscape (manual)', None))
    return plan


def setup(yes=False, open_engine=None):
    d = detect()
    plan = setup_plan(d, open_engine)
    if not plan:
        print('Everything needed is already installed.')
        return d
    print('Would install:')
    for name, cmd in plan:
        print('  - %s%s' % (name, ('   [%s]' % ' '.join(cmd)) if cmd else ''))
    if not yes:
        print('\nNothing installed yet. Re-run with --yes after the user agrees.')
        return d
    for name, cmd in plan:
        if not cmd:
            print('%s must be installed by hand: https://inkscape.org/release/ (and Ghostscript from https://ghostscript.com)' % name)
            continue
        print('Installing %s ...' % name)
        p = subprocess.run(cmd)
        print('  -> %s' % ('done' if p.returncode == 0 else 'FAILED (exit %d)' % p.returncode))
    return detect()
