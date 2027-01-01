"""Keep public documentation in English, including the validation reports."""
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
excluded = {".git", ".tmp", "node_modules", "dist", "coverage"}
cyrillic = re.compile(r"[\u0400-\u052f\u2de0-\u2dff\ua640-\ua69f]")


def documents(folder):
    for path in folder.iterdir():
        if path.is_symlink() or path.name in excluded or path == root / "docs":
            continue
        if path.is_dir():
            yield from documents(path)
        elif path.suffix.lower() in {".md", ".mdx", ".rst", ".txt"}:
            yield path


def main():
    count = 0
    errors = []
    for path in documents(root):
        count += 1
        for line, text in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if cyrillic.search(text):
                errors.append(f"{path.relative_to(root)}:{line}: use English in public documentation")
                break
    print(f"Checked {count} documents, {len(errors)} issues")
    for error in sorted(errors):
        print(error, file=sys.stderr)
    return int(bool(errors))


if __name__ == "__main__":
    sys.exit(main())
