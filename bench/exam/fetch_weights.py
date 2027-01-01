"""Optional download of exactly one pinned set of public weights. No account required."""
import argparse
import json
from pathlib import Path
import re

from huggingface_hub import HfApi, snapshot_download

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('model', choices=('qwen25-coder', 'qwen3', 'smollm3'))
parser.add_argument('destination', type=Path, help='New directory for this model')
args = parser.parse_args()
path = Path(__file__).parent / 'answers' / (args.model + '.jsonl')
with path.open(encoding='utf-8') as transcript:
    settings = json.loads(transcript.readline())['settings']
repo, revision = settings['repo'], settings['revision']
if not re.fullmatch(r'mlx-community/[A-Za-z0-9_.-]+', repo) or not re.fullmatch('[a-f0-9]{40}', revision):
    raise ValueError('Invalid model reference')
if args.destination.exists():
    parser.error('Destination already exists. Choose a fresh directory.')
info = HfApi(token=False).model_info(repo, revision=revision, files_metadata=True)
allowed = re.compile(
    r'model\.safetensors(?:\.index\.json)?|config\.json|generation_config\.json|'
    r'tokenizer(?:_config)?\.json|special_tokens_map\.json|added_tokens\.json|'
    r'vocab\.json|merges\.txt|chat_template\.jinja'
)
files = {s.rfilename: s.size for s in info.siblings if allowed.fullmatch(s.rfilename)}
size = sum(files.values())
if info.sha != revision or 'model.safetensors' not in files or size != settings['bytes']:
    raise RuntimeError('Model metadata differs from the recorded input.')
args.destination.mkdir(parents=True)
snapshot_download(repo, revision=revision, token=False, allow_patterns=list(files),
                  local_dir=args.destination, max_workers=2)
for name, length in files.items():
    if (args.destination / name).stat().st_size != length:
        raise RuntimeError('Unexpected size for ' + name)
receipt = dict(repo=repo, revision=revision, bytes=size)
(args.destination / 'local-revision.json').write_text(json.dumps(receipt) + '\n', encoding='utf-8')
print(repo, revision, size, 'bytes')
