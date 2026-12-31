# Rover Rally production

[Actions](https://github.com/veyra-lang/labs/actions/workflows/rover-server.yml)
runs the tests on every push to main. Check the [live revision](https://mp.leonida-drive.io/rally/health)
against the successful run. Use **Run workflow** on main to retry a transient
failure. Repeating the current revision probes it without restarting the service.
The website and other services on the host have their own release paths.

## Production layout

- The existing `rover-rally.service` starts `server.mjs` as a dynamic, unprivileged user
  under `/opt/rover-rally/current`. Node is at `/usr/local/bin/node`. The process
  writes to its systemd state directory `/var/lib/rover-rally`. Caddy owns TLS.
- The service drop-in `production.conf` is installed at
  `/etc/systemd/system/rover-rally.service.d/90-production.conf`.
  Candidate and production processes have separate identities and databases.
- The trusted files `rollout.py` (0755) and `probe.py` (0644) are installed by
  an administrator in `/usr/local/lib/rover-server`. They and their parent directories
  are root-owned. The deployment itself **cannot replace these files**. Review and
  install host configuration changes separately with the administrator account.
  Use `systemctl daemon-reload` after changing the drop-in.
- The trigger is a dedicated SSH key scoped to the GitHub environment
  `rover-server-production`. The only allowed branch is `main`. Its secret
  `ROVER_RELEASE_KEY` is independent of every personal key. The variable
  `ROVER_KNOWN_HOST` holds the verified SSH host key for `mp.leonida-drive.io`.
  Do not disable host verification on rotation.
- `rover-deploy` has a locked password, root-owned home and SSH directory.
  Its authorized key starts with
  `restrict,command="/usr/bin/sudo -n /usr/local/lib/rover-server/rollout.py"`.
  The sudoers entry is `rover-deploy ALL=(root) NOPASSWD: /usr/local/lib/rover-server/rollout.py ""`.
  The empty argument list matters. Only a 40-character commit ID is read on stdin.
  Checkout and dependency installation run without privileges or npm lifecycle scripts.
- A systemd transaction continues if the SSH client disconnects. Check it before
  retrying. `current` and `previous` under `/opt/rover-rally` point to the installed
  server directories. Backups and the release lock live under this root.

## Troubleshooting

On the VM, substitute the full commit ID from the workflow for `<revision>`.

```sh
systemctl status rover-rally --no-pager
sudo journalctl -u rover-publish-<revision> -u rover-rally-check -u rover-rally --since '30 minutes ago'
readlink -f /opt/rover-rally/current
curl -fsS https://mp.leonida-drive.io/rally/health
```

If a regression passes the probes, revert the offending change on main to
trigger another tested release. For a database schema downgrade, stop the
service first and preserve the current database, WAL and journal. Choose the
matching pre-release snapshot under `/opt/rover-rally/backups` only after
checking which records would be lost. SQLite files must have the service's
ownership and permissions. Never replace a live database.

Run the checks for the currently selected main revision on the candidate
port only with `sudo /usr/local/lib/rover-server/rollout.py preflight <revision>`.
The old process and live database remain untouched. Host prerequisites are
Ubuntu 24.04 with systemd, git, Python 3, setpriv, npm and Node 22.13 or newer.
