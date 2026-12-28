"""Count independently encoded message contents. No provider or network client."""

import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
from importlib.metadata import version


VOCAB = "https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken"
CHECK = "446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d"
PIN = "0.12.0"


def offline(event, _args):
    if event.startswith("socket."):
        raise RuntimeError("The token study is offline.")


def encoding(directory):
    raw = (directory / "o200k_base.tiktoken").read_bytes()
    if hashlib.sha256(raw).hexdigest() != CHECK:
        raise ValueError("The local vocabulary does not match the tiktoken release.")
    sys.path.insert(0, str(directory / "python"))
    if version("tiktoken") != PIN:
        raise ValueError("Install tiktoken==" + PIN + " in the study directory.")
    import tiktoken

    # Populate the cache using the official loader's key. Only the verified
    # local bytes are eligible, even if an installed registry has changed.
    with tempfile.TemporaryDirectory(dir=directory) as cache:
        os.environ["TIKTOKEN_CACHE_DIR"] = cache
        name = hashlib.sha1(VOCAB.encode(), usedforsecurity=False).hexdigest()
        (Path(cache) / name).write_bytes(raw)
        return tiktoken.get_encoding("o200k_base")


if __name__ == "__main__":
    sys.addaudithook(offline)
    enc = encoding(Path(sys.argv[1]).resolve())
    messages = json.load(sys.stdin)
    counts = [len(enc.encode_ordinary(text)) for text in messages]
    print(json.dumps({"encoding": enc.name, "version": PIN, "sha256": CHECK, "counts": counts}))
