#!/usr/bin/python3 -I
"""Trusted host-side release gate for the Rover server. Never run from a checkout as root."""
import fcntl
import os
from pathlib import Path
import pwd
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

# Only this separately installed, root-owned copy is used by the trigger.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import probe

ROOT = Path("/opt/rover-rally")
RELEASES = ROOT / "releases"
BACKUPS = ROOT / "backups"
CURRENT = ROOT / "current"
PREVIOUS = ROOT / "previous"
DATA = Path("/var/lib/private/rover-rally")  # systemd StateDirectory with DynamicUser
REMOTE = "https://github.com/veyra-lang/labs.git"
BRANCH = "refs/heads/main"
SSH_USER = "rover-deploy"
UNIT = "rover-rally.service"
STAGE = "rover-rally-check.service"
LIVE, TEST = 8796, 8091
SHA = re.compile(r"[a-f0-9]{40}")
PRINT = re.compile(r"[a-f0-9]{16}")
NODE = ["/usr/local/bin/node", "--no-addons", "--max-old-space-size=96", "--max-semi-space-size=4"]
ENV = {"PATH": "/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "GIT_TERMINAL_PROMPT": "0"}


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def run(*args, cwd="/", timeout=90, env=ENV):
    return subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, env=env, text=True,
                          stdout=subprocess.PIPE, check=True, timeout=timeout).stdout.strip()


def unprivileged(*args, cwd="/", home="/nonexistent"):
    return run("/usr/bin/setpriv", "--reuid", SSH_USER, "--regid", SSH_USER,
               "--clear-groups", "--no-new-privs", *args, cwd=cwd, env={**ENV, "HOME": str(home)})


def head():
    ref = unprivileged("git", "ls-remote", "--exit-code", REMOTE, BRANCH).split()
    require(len(ref) == 2 and ref[1] == BRANCH and SHA.fullmatch(ref[0]), "No main revision")
    return ref[0]


def paths(folder):
    yield folder
    yield from folder.rglob("*")


def prepare(sha):
    """Fetch only server and shared rules. No build scripts or executable hooks."""
    dest = RELEASES / sha
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=ROOT, prefix=".fetch-") as name:
            tmp = Path(name)
            user = pwd.getpwnam(SSH_USER)
            os.chown(tmp, user.pw_uid, user.pw_gid)

            def git(*args):
                return unprivileged("git", *args, cwd=tmp, home=tmp)

            git("init", "--quiet")
            git("remote", "add", "origin", REMOTE)
            git("fetch", "--quiet", "--no-tags", "--depth=1", "--filter=blob:none", "origin", BRANCH)
            require(git("rev-parse", "FETCH_HEAD") == sha, "main changed during fetch")
            # A path-limited checkout fetches each missing blob separately on Git 2.43.
            # A sparse tree checkout groups the two directories into one Git transfer.
            git("sparse-checkout", "set", "--cone", "web/rover-server", "web/rover-pack")
            git("checkout", "--quiet", "--detach", "FETCH_HEAD")
            web = tmp / "web"
            app = web / "rover-server"
            require(all(not p.is_symlink() for p in paths(web)), "Unexpected link in source")
            require(not (app / ".npmrc").exists(), "Do not load project npm configuration")
            unprivileged("npm", "ci", "--omit=dev", "--ignore-scripts", "--no-audit",
                         "--no-fund", "--fetch-retries=1", cwd=app, home=tmp)
            # Make the release immutable to the service and the unprivileged fetcher.
            for path in paths(web):
                st = path.lstat()
                directory = stat.S_ISDIR(st.st_mode)
                require(directory or (stat.S_ISREG(st.st_mode) and st.st_nlink == 1),
                        "Unsafe file in release")
                os.chown(path, 0, 0)
                path.chmod(0o755 if directory else 0o644)
            with (app / ".release").open("x") as f:
                f.write("ROVER_REVISION=" + sha + "\n")
            (app / ".release").chmod(0o644)
            # Cone mode also checks out files at the root of web/. Only ship the two trees.
            bundle = tmp / ".rover-bundle"
            bundle.mkdir(mode=0o755)
            for name in ("rover-server", "rover-pack"):
                (web / name).rename(bundle / name)
            bundle.rename(dest)
    app = dest / "rover-server"
    match = re.search(r"^export const PRINT = '([0-9a-f]{16})'", (app / "game/print.mjs").read_text(), re.M)
    require(match, "Missing simulation fingerprint")
    return app, match[1]


def candidate(app, sha, fingerprint):
    """Test a separate dynamic user, private database and loopback port before draining."""
    props = ["DynamicUser=yes", "PrivateTmp=yes", "ProtectSystem=strict", "ProtectHome=yes",
             "NoNewPrivileges=yes", "PrivateDevices=yes", "CapabilityBoundingSet=",
             "MemoryHigh=320M", "MemoryMax=384M", "CPUQuota=35%", "TasksMax=36", "RuntimeMaxSec=120",
             "TimeoutStopSec=10", "IPAddressDeny=any", "IPAddressAllow=localhost"]
    settings = [f"PORT={TEST}", "ROVER_DATA=/tmp/rally-check", "ROVER_HOST=127.0.0.1",
                "ROVER_THREADS=1", "ROVER_DRAIN=0", "ROVER_PROXIES=1",
                f"ROVER_ORIGINS={probe.ORIGIN}", f"ROVER_REVISION={sha}"]
    run("systemd-run", "--quiet", "--collect", "--unit=" + STAGE, "--working-directory=" + str(app),
        *["-p" + v for v in props], *["--setenv=" + v for v in settings], *NODE, "server.mjs")
    try:
        probe.check(TEST, sha, fingerprint, seconds=30)
        time.sleep(30)  # let the course cache warm up under the live resource limits
        result = probe.check(TEST, sha, fingerprint, seconds=2)
        print("Candidate OK", sha, fingerprint, result["memory"], "MB", flush=True)
        print(run("systemctl", "show", STAGE, "-p", "MemoryPeak", "-p", "MemoryCurrent"))
    finally:
        run("systemctl", "stop", STAGE, timeout=20)


def point(link, target):
    require(link.is_symlink() or not link.exists(), "Expected a release symlink")
    temp = link.with_name("." + link.name + ".next")
    temp.unlink(missing_ok=True)
    temp.symlink_to(target)
    os.replace(temp, link)


def database_files():
    if DATA.exists():
        require(DATA.is_dir() and not DATA.is_symlink(), "State directory must be real")
        for p in DATA.glob("rally.db*"):
            st = p.lstat()
            require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, "Unsafe database file")
            yield p


def snapshot():
    # The only writer has finished. Include any WAL/journal left by an unclean exit.
    target = Path(tempfile.mkdtemp(dir=BACKUPS, prefix="before-"))
    for p in database_files():
        shutil.copy2(p, target / p.name)
    return target


def restore(saved):
    # Retain the failed state for recovery. Never overwrite an unknown live database.
    failed = saved / "failed"
    failed.mkdir(mode=0o700)
    for p in database_files():
        p.rename(failed / p.name)
    for p in saved.glob("rally.db*"):
        dst = DATA / p.name
        shutil.copy2(p, dst)
        os.chown(dst, DATA.stat().st_uid, DATA.stat().st_gid)


def stop():
    run("systemctl", "stop", UNIT, timeout=300)


def start():
    run("systemctl", "start", UNIT)


def activate(app, sha, fingerprint):
    old = CURRENT.resolve(strict=True)
    require(old.is_relative_to(ROOT) and (old / "server.mjs").is_file(), "Unknown live layout")
    if old == app:
        probe.check(LIVE, sha, fingerprint)
        return
    before = probe.health(LIVE)
    if "active" in before:  # the legacy service has no graceful drain
        require(before["active"] == 0, "A legacy race is still in progress")
    saved = None
    stop()
    try:
        saved = snapshot()
        point(CURRENT, app)
        start()
        probe.check(LIVE, sha, fingerprint, seconds=30)
        time.sleep(3)
        probe.check(LIVE, sha, fingerprint, seconds=3)
        # Also validate the actual TLS route before considering a rollout successful.
        probe.check(None, sha, fingerprint, seconds=12)
        point(PREVIOUS, old)
    except BaseException:
        print("Activation failed. Returning to the previous release.", file=sys.stderr)
        stop()
        point(CURRENT, old)
        if saved is not None:
            restore(saved)
        start()
        for attempt in range(40):
            try:
                require(probe.health(LIVE).get("revision") == before.get("revision"),
                        "Previous revision did not return")
                break
            except (OSError, RuntimeError):
                if attempt == 39:
                    raise
                time.sleep(0.5)
        raise


def cleanup():
    keep = {CURRENT.resolve().parent, PREVIOUS.resolve().parent}
    recent = lambda entries: sorted(entries, key=lambda p: p.stat().st_mtime, reverse=True)
    for folder in recent([d for d in RELEASES.iterdir() if SHA.fullmatch(d.name)])[4:]:
        if folder not in keep:
            shutil.rmtree(folder)
    for folder in recent(BACKUPS.glob("before-*"))[4:]:
        if not (folder / "failed").exists():
            shutil.rmtree(folder)


def deploy(sha, *, preflight=False):
    require(SHA.fullmatch(sha), "Invalid revision")
    with (ROOT / ".deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        require(head() == sha, "This revision is no longer main")
        if CURRENT.resolve() == RELEASES / sha / "rover-server" and not preflight:
            probe.check(LIVE, sha)
            return
        app, fingerprint = prepare(sha)
        candidate(app, sha, fingerprint)
        if not preflight:
            require(head() == sha, "main moved while checking the candidate")
            activate(app, sha, fingerprint)
            cleanup()
            print("Released", sha, fingerprint)


def trigger():
    # The forced SSH command has no arguments. Only a full lowercase commit ID is accepted.
    line = sys.stdin.buffer.readline(42)
    require(re.fullmatch(rb"[0-9a-f]{40}\n", line), "One revision required")
    sha = line[:40].decode("ascii")
    # Keep the transaction alive under systemd even if the CI runner disconnects.
    run("systemd-run", "--quiet", "--collect", "--wait", "--unit=rover-publish-" + sha,
        "/usr/local/lib/rover-server/rollout.py", "activate", sha, timeout=780)
    status = probe.health(LIVE)
    require(status.get("revision") == sha and PRINT.fullmatch(status["print"]), "Wrong live server")
    print("Rover Rally deployed", sha, status["print"])


if __name__ == "__main__":
    os.umask(0o022)
    if len(sys.argv) == 1:
        trigger()
    elif len(sys.argv) == 3 and sys.argv[1] in ("activate", "preflight"):
        deploy(sys.argv[2], preflight=sys.argv[1] == "preflight")
    else:
        sys.exit("Expected a deployment request")
