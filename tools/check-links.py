"""Check the static release under the actual project Pages prefix."""

import json
import re
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

web = "https://veyra-lang.github.io/veyra/"
repo = "https://github.com/veyra-lang/labs/"
language = "https://github.com/veyra-lang/veyra/"
root = Path("docs").resolve()
native = set(json.loads(Path("language.lock.json").read_text())["files"])
native.update(("compiler", "compiler/engine", "LICENSE", "README.md", "CONTRIBUTING.md", "SECURITY.md", "Makefile", "docs", "examples", "tests", "tests/atlas"))
links = defaultdict(set)
issues = set()
ids = {}
choices = set()
studio_routes = {
    "studio/index.html": r"(?:orchard|midnight|crossing|empty|chart)",
    "studio/play.html": r"(?:tidepost|prism[1-9]?|sparks|empty)",
    "studio/start.html": r"(?:orchard|midnight|crossing|tidepost|prism|sparks)",
}


class Scan(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        ids[path] = set()
        self.scopes = [ids[path]]

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if self.path == "ideas/index.html" and tag == "a" and key == "data-key":
                choices.add(value)
            if key == "id" and value:
                if value in self.scopes[-1]:
                    issues.add(f"{self.path} contains duplicate ID {value}")
                self.scopes[-1].add(value)
            if (
                key in ["href", "src", "poster"]
                and value
                and not value.startswith(("data:", "blob:"))
            ):
                links[self.path].add(urljoin(web + self.path, value))
        # A template owns an inert DocumentFragment. Its IDs are not in the
        # document until a caller inserts the fragment.
        if tag == 'template':
            self.scopes.append(set())

    def handle_endtag(self, tag):
        if tag == 'template' and len(self.scopes) > 1:
            self.scopes.pop()


for f in root.rglob("*.html"):
    parser = Scan(f.relative_to(root).as_posix())
    parser.feed(f.read_text())
    parser.close()
for f in [
    Path("README.md"),
    Path("SECURITY.md"),
    Path("THIRD_PARTY.md"),
    Path("CONTRIBUTING.md"),
    *Path("manual").glob("*.md"),
    *Path("packages").glob("*/README.md"),
]:
    for href in re.findall(r"\]\(([^\s()]+)\)", f.read_text()):
        links[str(f)].add(urljoin(repo + "blob/main/" + str(f), href))
for f in root.glob("llms*.txt"):
    for href in re.findall(r"\]\(([^\s()]+)\)", f.read_text()):
        links[f.name].add(urljoin(web, href))
count = 0
for source, targets in sorted(links.items()):
    for target in sorted(targets):
        uri = urlsplit(target)
        path = unquote(uri.path)
        if uri.hostname == "veyra-lang.github.io":
            if not path.startswith("/veyra/"):
                issues.add(f"{source} escapes project path: {path}")
                continue
            path = path[7:]
            full = root / path
            if full.is_dir():
                full = full / "index.html"
            if not full.is_file() or root not in full.resolve().parents:
                issues.add(f"{source} missing {path}")
                continue
            key = full.relative_to(root).as_posix()
            fragment = unquote(uri.fragment)
            dynamic = {"lab/index.html", "benchmarks/index.html", "mark/index.html"}
            if (
                key == "ideas/index.html"
                and fragment in choices
                and re.fullmatch(r"[a-z0-9-]+", fragment)
            ):
                # Hash navigation selects a program. Require both the source and its public copy.
                sample = Path("examples/seeds", fragment + ".vey")
                shipped = root / "ideas" / (fragment + ".vey")
                if (
                    not sample.is_file()
                    or not shipped.is_file()
                    or sample.read_bytes() != shipped.read_bytes()
                ):
                    issues.add(f"{source} missing or stale experiment {fragment}")
                count += 1
                continue
            if key == "benchmarks/frames.html" and fragment in {
                "orchard",
                "midnight",
                "crossing",
                "tidepost",
                "prism",
                "sparks",
            }:
                count += 1
                continue
            if key == "powder/index.html" and fragment in {"code", "en/code", "ru/code"}:
                if "code-panel" not in ids[key]:
                    issues.add(f"{source} missing the Last Light code panel")
                count += 1
                continue
            if key == "studio/rollback.html" and fragment in {"en", "ru"}:
                count += 1
                continue
            if key in studio_routes and re.fullmatch(studio_routes[key] + r"/(?:en|ru)", fragment):
                count += 1
                continue
            if key in ids and fragment and key not in dynamic and fragment not in ids[key]:
                issues.add(f"{source} missing {key}#{fragment}")
            count += 1
        elif target.startswith(repo + "blob/main/") or target.startswith(repo + "tree/main/"):
            file = Path(path.split("/main/", 1)[1])
            if not file.exists() or ".." in file.parts or file.is_absolute():
                issues.add(f"{source} missing repository resource {path}")
            count += 1
        elif target.startswith(language + "blob/main/") or target.startswith(language + "tree/main/"):
            name = path.split("/main/", 1)[1].rstrip("/")
            if name not in native:
                issues.add(f"{source} unknown language resource {name}")
            count += 1
        elif uri.scheme != "https":
            issues.add(f"{source} unexpected link protocol {uri.scheme}")
print(f"{len(ids)} HTML pages, {count} internal references, {len(issues)} issues")
for error in sorted(issues):
    print(error)
if issues:
    raise SystemExit(1)
