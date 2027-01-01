"""Assemble the downloadable Labs collection from a built site and a pinned Engine release.

The only optional input is the adapted, merged checkpoint. This tool never uploads files,
uses a network connection or modifies the build it reads.
"""
import argparse
import base64
import hashlib
from html import escape, unescape
import json
from pathlib import Path
import re
import shutil
import stat
import subprocess
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
PACK = ROOT / 'web' / 'collection'
ADAPTER = ROOT / 'bench' / 'ledger' / 'edition-2' / 'adapter'
VERSION = json.loads((ROOT / 'tools' / 'npm' / 'release.json').read_bytes())['kit']
ENGINE = '0.4.0'
SITE_DIGEST = 'c50633be6779b9add132480f5e01345db49e0ff0fb1eb10e58e219fb9db0c8a0'
FW = ('manrope-latin-600-normal.woff2', 'manrope-latin-800-normal.woff2')
ENGINE_EXAMPLES = (
    ('wheel', 'Mimo & the Moonwheel', 'Balance racing', 'games', 'wheel.jpg'),
    ('murmuration', 'Murmuration', 'Flock simulation', 'simulations', 'flight.jpg'),
    ('island', 'Cala Luma', 'Island building', 'simulations', 'cala.jpg'),
    ('lighting', 'The Sun Room', 'Light and materials', 'simulations', 'blue.webp'),
    ('character', 'Kite Post', 'Mountain delivery', 'games', 'character.jpg'),
)
LAB_EXAMPLES = (
    ('arcade', 'Fizz Riot', 'First-person arena', 'games'),
    ('powder', 'Last Light', 'Downhill racing', 'games'),
    ('ledger', 'Ledger', 'Ask about orders', 'tools'),
)
SIMULATIONS = {'orbit', 'islet', 'attention', 'bulb', 'wind', 'coral', 'verse', 'loom'}
FEATURED = ['wheel', 'arcade', 'murmuration']


def require(ok, label):
    if not ok:
        raise ValueError(label)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def file_digest(path):
    with path.open('rb') as f:
        return stream_digest(f)


def stream_digest(f):
    code = hashlib.sha256()
    for chunk in iter(lambda: f.read(1024 * 1024), b''):
        code.update(chunk)
    return code.hexdigest()


def json_bytes(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode()


def archive(path, files, note=b''):
    """Stream process the checkpoint. Reopen each member and verify it after packaging."""
    manifest = {}
    for name, value in files.items():
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9./_-]*', name) and '..' not in name,
                'Invalid release entry ' + name)
        if isinstance(value, Path):
            require(value.is_file() and not value.is_symlink(), 'A regular file is required for ' + name)
            manifest[name] = file_digest(value)
        else:
            manifest[name] = sha(value)
    sums = ''.join(f'{manifest[name]}  {name}\n' for name in sorted(manifest))
    files = {**files, 'SHA256SUMS': sums.encode()}
    manifest['SHA256SUMS'] = sha(sums.encode())
    with zipfile.ZipFile(path, 'x') as out:
        out.comment = note
        for name, value in sorted(files.items()):
            entry = zipfile.ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | 0o644) << 16
            entry.compress_type = zipfile.ZIP_DEFLATED
            if name == 'ledger.bin':
                entry.comment = note
            if isinstance(value, Path):
                with out.open(entry, 'w') as dst, value.open('rb') as src:
                    shutil.copyfileobj(src, dst, length=1024 * 1024)
            else:
                out.writestr(entry, value)
    with zipfile.ZipFile(path) as saved:
        require(saved.namelist() == sorted(manifest), 'Archive inventory')
        for name, digest in manifest.items():
            with saved.open(name) as member:
                require(stream_digest(member) == digest, 'Archive bytes ' + name)
    return manifest


def read_catalog():
    script = "import {catalog} from './gallery/catalog.mjs'; process.stdout.write(JSON.stringify(catalog))"
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '--eval', script], cwd=ROOT, timeout=30))


def collection(site, destination):
    require(file_digest(site) == SITE_DIGEST, 'The Engine site is not the pinned release.')
    files = {
        'LICENSE.txt': ROOT / 'LICENSE',
        'README.md': PACK / 'README.md',
        'assets/fonts.txt': DOCS / 'assets' / 'fonts.txt',
        'assets/mark.svg': ROOT / 'brand' / 'mark.svg',
    }
    for font in FW:
        files['assets/' + font] = DOCS / 'assets' / font
    entries = {}

    def add(key, title, kind, section, source, cover, suffix='jpg'):
        require(re.fullmatch('[a-z0-9-]+', key) and key not in entries, 'Entry key ' + key)
        app, image = f'open/{key}.html', f'assets/{key}.{suffix}'
        files[app], files[image] = source, cover
        entries[key] = dict(id=key, title=unescape(title), genre=unescape(kind), category=section,
                            path=app, image=image)

    with zipfile.ZipFile(site) as engine:
        files['engine-license.txt'] = engine.read('LICENSE.txt')
        for key, title, kind, group, thumb in ENGINE_EXAMPLES:
            add(key, title, kind, group, engine.read(key + '/index.html'),
                DOCS / 'assets' / (key + '.jpg') if group == 'games' else engine.read('assets/' + thumb),
                thumb.split('.')[-1])
    for key, title, kind, group in LAB_EXAMPLES:
        add(key, title, kind, group, DOCS / key / 'index.html', DOCS / 'assets' / (key + '.jpg'))
    for entry in read_catalog():
        key = entry['id']
        subdir = 'play/' if key == 'play' else 'd/' + key + '/'
        require(entry['url'] == subdir, 'Review the route for ' + key)
        kind = 'games' if entry['game'] else 'simulations' if key in SIMULATIONS else 'tools'
        add(key, entry['name'], entry['genre'], kind, DOCS / subdir / 'index.html',
            DOCS / 'assets' / (key + '.jpg'))

    def card(entry, large=False):
        image = escape(entry['image'])
        label = escape(entry['title'])
        genre = escape(entry['genre'])
        return (f'<a class="entry" href="{entry["path"]}"><span class="art">'
                f'<img src="{image}" alt="" loading="{"eager" if large else "lazy"}"></span>'
                f'<span class="copy"><span class="genre">{genre}</span>'
                f'<strong>{label}</strong></span></a>')

    body = (PACK / 'index.html').read_text(encoding='utf-8')
    css = (PACK / 'style.css').read_text(encoding='utf-8')
    for font in FW:
        css = css.replace(font, 'assets/' + font)
    digest = base64.b64encode(hashlib.sha256(css.encode()).digest()).decode('ascii')
    body = body.replace('/* collection css */', css).replace('STYLE_DIGEST', digest)
    body = body.replace('<!-- count -->', str(len(entries))).replace('<!-- version -->', VERSION)
    body = body.replace('<!-- featured -->', '\n'.join(card(entries[k], True) for k in FEATURED))
    for section in ('games', 'simulations', 'tools'):
        items = [e for k, e in entries.items() if k not in FEATURED and e['category'] == section]
        items.sort(key=lambda e: e['title'].casefold())
        body = body.replace('<!-- ' + section + ' -->', '\n'.join(card(e) for e in items))
    require(body.count('href="open/') == len(entries), 'Missing or repeated program')
    files['index.html'] = body.encode()
    files['collection.json'] = json_bytes(dict(version=VERSION, engine=ENGINE,
                                               programs=list(entries.values())))
    # The original 0.4.0 archive is immutable. Revision 2 fixes Mimo's results panel.
    suffix = '-r2' if VERSION == '0.4.0' else ''
    name = f'veyra-collection-{VERSION}{suffix}.zip'
    manifest = archive(destination / name, files)
    return dict(name=name, programs=len(entries), files=manifest)


def ledger(model, destination):
    info = json.loads((ADAPTER / 'ledger.json').read_bytes())
    require(model.stat().st_size == info['fileBytes'] and file_digest(model) == info['sha256'],
            'The optional checkpoint does not match the reviewed model.')
    require(info['parameters'] == 441147392 and info['fileBytes'] == 442722912, 'Model dimensions')
    guide = PACK / 'ledger.md'
    require(info['sha256'] in guide.read_text(encoding='utf-8'), 'Checkpoint instructions')
    notice = ROOT / 'bench' / 'ledger' / 'NOTICE.txt'
    files = {
        'ledger.bin': model,
        'ledger.json': ADAPTER / 'ledger.json',
        'shape.vey': ADAPTER / 'shape.vey',
        'README.md': guide,
        'NOTICE.txt': notice,
        'QWEN-LICENSE.txt': notice.parent / 'QWEN-LICENSE.txt',
        'LICENSE.txt': ROOT / 'LICENSE',
        'index.html': DOCS / 'ledger' / 'index.html',
        'sample.csv': DOCS / 'ledger' / 'sample.csv',
    }
    name = f'veyra-ledger-local-{VERSION}.zip'
    return dict(name=name, files=archive(destination / name, files, notice.read_bytes()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--engine-site', type=Path, required=True)
    parser.add_argument('--ledger', type=Path, help='Optional merged ledger.bin')
    parser.add_argument('--source', required=True, help='Full source revision of the clean build')
    opts = parser.parse_args()
    require(re.fullmatch('[a-f0-9]{40}', opts.source), 'Source revision')
    actual = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', 'HEAD'], text=True).strip()
    require(opts.source == actual, 'Source revision mismatch')
    changes = subprocess.check_output(
        ['git', '-C', str(ROOT), 'status', '--porcelain', '--untracked-files=normal'])
    require(not changes, 'Build and package a clean source revision.')
    dest = opts.destination.resolve()
    require(not dest.exists() and dest.parent.is_dir(), 'Use a new folder under an existing directory')
    with TemporaryDirectory(prefix='.labs-', dir=dest.parent) as tmp:
        stage = Path(tmp)
        outputs = [collection(opts.engine_site, stage)]
        if opts.ledger:
            outputs.append(ledger(opts.ledger, stage))
        for source, name in [
            ('benchmark-inputs.zip', f'veyra-benchmarks-{VERSION}.zip'),
            (f'veyra-{VERSION}.vsix', f'veyra-{VERSION}.vsix'),
        ]:
            path = DOCS / 'downloads' / source
            with zipfile.ZipFile(path) as check:
                require(check.testzip() is None, name)
            shutil.copyfile(path, stage / name)
            outputs.append(dict(name=name))
        for item in outputs:
            path = stage / item['name']
            item.update(sha256=file_digest(path), bytes=path.stat().st_size)
        inventory = dict(version=VERSION, source=actual, engine=ENGINE,
                         engineArchive=SITE_DIGEST, artifacts=outputs)
        (stage / 'manifest.json').write_bytes(json_bytes(inventory))
        sums = ''.join(f'{file_digest(p)}  {p.name}\n' for p in sorted(stage.iterdir()))
        (stage / 'SHA256SUMS').write_bytes(sums.encode('ascii'))
        stage.rename(dest)
        print('Verified', len(outputs), 'downloads and', outputs[0]['programs'], 'offline projects.')


if __name__ == '__main__':
    main()
