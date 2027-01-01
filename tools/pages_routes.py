"""Entrypoints owned by the independent games and simulation publishers."""
from pathlib import PurePosixPath

ENTRYPOINTS = frozenset({
    "games/backstage/index.html",
    "games/below-the-blue/index.html",
    "games/borrowed-crown/index.html",
    "games/chess/index.html",
    "games/dead-air/index.html",
    "games/fizz-riot/index.html",
    "games/index.html",
    "games/kite-post/index.html",
    "games/last-light/index.html",
    "games/last-train-home/index.html",
    "games/mimo/index.html",
    "games/paper-bridge/index.html",
    "games/prism-abbey/index.html",
    "games/red-thread/index.html",
    "games/rover-rally/index.html",
    "games/runeweaver/index.html",
    "games/second-take/index.html",
    "games/skyline-rush/index.html",
    "games/skyloam/index.html",
    "games/winter-post/index.html",
    "leonida/index.html",
    "rover/index.html",
})
SHARED_ROOTS = sorted({PurePosixPath(path).parts[0] for path in ENTRYPOINTS})


def published_entry(path):
    return (path + "index.html" if path.endswith("/") else path) in ENTRYPOINTS
