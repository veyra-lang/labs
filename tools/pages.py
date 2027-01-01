"""Build Pages from a Git commit in a disposable, isolated checkout.

Without --prepare this only verifies a build. With --prepare it also creates
a local commit descending from the language gh-pages branch. Nothing here has network
write permissions or performs a push. Never stage the developer's docs folder.
"""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from pages_routes import ENTRYPOINTS, SHARED_ROOTS

root = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def checkout(source, folder, index):
    os.environ["GIT_INDEX_FILE"] = str(index)
    try:
        git("read-tree", source)
        git("checkout-index", "--all", "--prefix=" + folder.as_posix() + "/")
    finally:
        del os.environ["GIT_INDEX_FILE"]


def stage(site, index, parent):
    os.environ["GIT_INDEX_FILE"] = str(index)
    try:
        git("read-tree", "--empty")
        git("--work-tree=" + str(site), "add", "--force", "--all", "--", ".")
        for name in SHARED_ROOTS:
            require(not (site / name).exists(), "Site overlaps independent content: " + name)
            git("read-tree", "--prefix=" + name + "/", parent + ":" + name)
        tree = git("write-tree")
        for name in SHARED_ROOTS:
            require(git("rev-parse", tree + ":" + name) == git("rev-parse", parent + ":" + name),
                    "Changed independent site: " + name)
        for entry in sorted(ENTRYPOINTS):
            require(git("cat-file", "-t", tree + ":" + entry) == "blob" and
                    int(git("cat-file", "-s", tree + ":" + entry)) > 0,
                    "Missing published entry: " + entry)
        require('id="code-panel"' in git("show", tree + ":games/last-light/index.html"),
                "Last Light code panel is unavailable.")
        return tree
    finally:
        del os.environ["GIT_INDEX_FILE"]


def inventory(site):
    required = {".nojekyll", "index.html", "lab/index.html", "guide/index.html",
                "benchmarks/index.html", "LICENSE.txt", "llms.txt", "sitemap.xml"}
    files = {}
    for path in site.rglob("*"):
        name = path.relative_to(site).as_posix()
        require(not path.is_symlink(), "Symbolic link in build: " + name)
        if path.is_dir():
            continue
        require(path.is_file() and (name == ".nojekyll" or all(
            not segment.startswith(".") for segment in name.split("/"))), "Invalid output: " + name)
        files[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    require(not required.difference(files), "Incomplete Pages build")
    return files


def verify_downloads(old, new):
    # The unversioned extension and corpus follow main. The old versioned
    # downloads have permanent URLs and immutable checksums.
    before = git("ls-tree", "-r", "--name-only", old, "downloads").splitlines()
    for path in before:
        if path.startswith("downloads/veyra-"):
            require(git("rev-parse", old + ":" + path) == git("rev-parse", new + ":" + path),
                    "Published download changed: " + path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline", action="store_true", help="use only the npm cache")
    parser.add_argument("--prepare", action="store_true", help="create a local Pages commit")
    parser.add_argument("--pages-remote", default="language", help="remote for veyra-lang/veyra")
    options = parser.parse_args()
    remote = options.pages_remote
    require(remote.isidentifier(), "Invalid remote name.")
    if options.prepare:
        target = git("remote", "get-url", "--push", remote).removesuffix(".git")
        require(target in {"https://github.com/veyra-lang/veyra", "git@github.com:veyra-lang/veyra"},
                "Use the veyra-lang/veyra remote for this site.")
    require(not os.environ.get("GIT_INDEX_FILE"), "Run outside a Git hook.")
    source = git("rev-parse", "HEAD")
    require(not git("ls-tree", "-r", "--name-only", source, "docs"),
            "The main branch must not track site output.")
    with tempfile.TemporaryDirectory(prefix="veyra-pages-") as tmp:
        folder = Path(tmp) / "source"
        folder.mkdir()
        checkout(source, folder, Path(tmp) / "source-index")

        def run(*cmd):
            subprocess.run(cmd, check=True, cwd=folder)

        npm = "npm.cmd" if os.name == "nt" else "npm"
        ci = [npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"]
        if options.offline:
            ci.append("--offline")
        run(sys.executable, "-B", "tools/check-docs.py")
        run(*ci)
        run(sys.executable, "tools/language.py")
        run("node", "tools/layout.mjs")
        run(npm, "run", "build:kit")
        run(npm, "run", "build")
        run(sys.executable, "tools/check-links.py")
        run(sys.executable, "tools/check-distribution.py")
        site = folder / "docs"
        # Collection downloads use the standalone games from the unmodified build.
        # Pages uses the permanent game URLs and forwards old invitations.
        run("node", "--input-type=module", "-e",
            "import {linkPublishedGames} from './tools/games.mjs'; linkPublishedGames('docs')")
        run(sys.executable, "-B", "tools/check-links.py")
        files = inventory(site)
        print(f"Checked {len(files)} site files from {source}.")
        if not options.prepare:
            return

        parent = git("rev-parse", "--verify", f"refs/remotes/{remote}/gh-pages")
        previous = git("ls-tree", "-r", "--name-only", parent, "--", *SHARED_ROOTS).splitlines()
        tree = stage(site, Path(tmp) / "pages-index", parent)
        staged = git("ls-tree", "-r", "--name-only", tree).splitlines()
        require(set(staged) == set(files).union(previous), "Unexpected files in Pages commit.")
        print(f"Preserved {len(previous)} independently published files.")
        lost = set(git("ls-tree", "-r", "--name-only", parent).splitlines()).difference(staged)
        require(not lost, "Published paths would disappear: " + ", ".join(sorted(lost)))
        verify_downloads(parent, tree)
        if tree == git("rev-parse", parent + "^{tree}"):
            print("The checked site already matches the language gh-pages branch.")
            return
        revision = git("commit-tree", tree, "-p", parent, "-m", "Build Veyra Pages from " + source)
        print("Prepared local commit", revision, "based on", parent)
        print("Review with git diff --stat", parent, revision)
        print("Publish with git push", remote, revision + ":refs/heads/gh-pages")


if __name__ == "__main__":
    main()
