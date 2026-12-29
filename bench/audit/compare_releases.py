"""Read the prior release compiler from the archived verified cohort without extracting any path."""
from pathlib import Path
import hashlib,json,zipfile
if not __debug__: raise RuntimeError('Run without -O')
here=Path(__file__).resolve().parent
repo=here.parents[1]
loaded=repo/'results/atlas.json'
current=json.loads(loaded.read_bytes())
digest=lambda b:hashlib.sha256(b).hexdigest()
dest=repo/'.tmp/compare-releases'
dest.mkdir(parents=True,exist_ok=True)
archive=repo/'bench/atlas/history/version-0.2.0/verification.zip'
with zipfile.ZipFile(archive) as z:
    prior=json.loads(z.read('results/atlas.json'))
    prev=prior['artifacts']
    after=current['artifacts']
    for name in ('atlas','atlas-repeat','atlas-ramp','atlas-flat'):
        assert prev==json.loads(z.read('results/'+name+'.json'))['artifacts']
        assert after==json.loads((repo/('results/'+name+'.json')).read_bytes())['artifacts']
    assert prev['libraries']==after['libraries']
    assert prev['glue']==after['glue']
    assert prev['source']==after['source']
    assert prev['inputs']==after['inputs']
    assert all(current[k]==prior[k] for k in ('protocol','calibration','options','rounds','common','order','cpu'))
    assert prior['tools']['veyra']=='0.2.0' and current['tools']['veyra']=='0.2.1'
    compiler=z.read('compiler/veyrac.wasm')
    assert digest(compiler)==prev['backend']['compiler']=='79d452f60aafe0aadaf5fe33e33e41f33eb0eeecf7308b2c806972d2e57e08b4'
    assert digest((repo/'compiler/browser.mjs').read_bytes())==prev['files']['../../compiler/browser.mjs']
    (dest/'prior.wasm').write_bytes(compiler)
    (dest/'prior.json').write_text(json.dumps(dict(old=prev,current=after,archive=digest(archive.read_bytes()))))
print('Both releases recorded the same native libraries, adapters, tasks and fixture digests.')
