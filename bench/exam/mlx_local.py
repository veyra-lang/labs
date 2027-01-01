"""Read prompts on stdin and write one JSON object per answer. All models must be local."""
from importlib.metadata import version
import json
from pathlib import Path
import sys
import time

import mlx.core as mx
from mlx_lm import load, generate
from mlx_lm.sample_utils import make_sampler

root = Path(sys.argv[1]).resolve(strict=True)
receipt = json.loads((root / "local-revision.json").read_text())
assert (root / "model.safetensors").is_file()
assert not (root / "config.py").exists()
model, tokenizer = load(root, tokenizer_config={"local_files_only": True, "trust_remote_code": False})
limit = 512
sampler = make_sampler(temp=0)
mx.random.seed(0)
print(json.dumps({
    **receipt, "modelRuntime": "mlx-lm", "versions": {
        p: version(p) for p in ["mlx", "mlx-lm", "transformers", "tokenizers"]
    }, "device": str(mx.default_device()), "maxTokens": limit, "temperature": 0,
    "thinking": False, "seed": 0,
}), flush=True)
for record in sys.stdin:
    user = json.loads(record)
    if not isinstance(user, str) or len(user.encode()) > 64000:
        raise ValueError("Expected one bounded text prompt.")
    tokens = tokenizer.apply_chat_template([{"role": "user", "content": user}],
                                           tokenize=True, add_generation_prompt=True,
                                           enable_thinking=False)
    start = time.monotonic()
    answer = generate(model, tokenizer, prompt=tokens, max_tokens=limit,
                      sampler=sampler, verbose=False)
    print(json.dumps({"answer": answer, "promptTokens": len(tokens),
                      "seconds": round(time.monotonic() - start, 3)}), flush=True)
