"""Exercise the VM release transaction with disposable data and a fake service manager."""
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import rollout as gate

NEW = "a" * 40
OLD = "b" * 40
FINGERPRINT = "0123456789abcdef"


class Rollout(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        variables = patch.multiple(
            gate, ROOT=root, CURRENT=root / "current", PREVIOUS=root / "previous",
            DATA=root / "state", RELEASES=root / "releases", BACKUPS=root / "backups",
        )
        variables.start()
        self.addCleanup(variables.stop)
        self.old = gate.RELEASES / OLD / "rover-server"
        self.new = gate.RELEASES / NEW / "rover-server"
        for path in (self.old, self.new, gate.DATA, gate.BACKUPS):
            path.mkdir(parents=True)
        for app in (self.old, self.new):
            (app / "server.mjs").touch()
        gate.CURRENT.symlink_to(self.old)
        self.db = gate.DATA / "rally.db"
        self.db.write_bytes(b"records")
        self.wal = gate.DATA / "rally.db-wal"
        self.wal.write_bytes(b"more records")
        self.start = self.mock(gate, "start")
        self.stop = self.mock(gate, "stop")
        self.check = self.mock(gate.probe, "check")
        self.health = self.mock(gate.probe, "health")
        self.health.return_value = {"ok": True, "revision": OLD}
        self.mock(gate.time, "sleep")

    def mock(self, module, name):
        tool = patch.object(module, name)
        self.addCleanup(tool.stop)
        return tool.start()

    def test_release(self):
        gate.activate(self.new, NEW, FINGERPRINT)
        self.assertEqual(gate.CURRENT.resolve(), self.new)
        self.assertEqual(gate.PREVIOUS.resolve(), self.old)
        self.assertEqual(self.check.call_args.args, (None, NEW, FINGERPRINT))
        self.assertEqual(self.db.read_bytes(), b"records")
        self.assertEqual(next(gate.BACKUPS.glob("*/rally.db-wal")).read_bytes(), b"more records")
        self.stop.assert_called_once()

    def test_public_failure_restores_database_and_release(self):
        def simulate_start():
            if gate.CURRENT.resolve() == self.new:
                self.db.write_bytes(b"new schema")
                self.wal.unlink()
        self.start.side_effect = simulate_start
        self.check.side_effect = [None, None, RuntimeError("no TLS")]
        with self.assertRaisesRegex(RuntimeError, "no TLS"):
            gate.activate(self.new, NEW, FINGERPRINT)
        self.assertEqual(self.old, gate.CURRENT.resolve())
        self.assertEqual(self.db.read_bytes(), b"records")
        self.assertEqual(self.wal.read_bytes(), b"more records")
        self.assertEqual(next(gate.BACKUPS.glob("*/failed/rally.db")).read_bytes(), b"new schema")
        self.assertEqual(self.start.call_count, 2)

    def test_active_classic_race_stays_running(self):
        self.health.return_value = {"ok": True, "active": 1}
        with self.assertRaisesRegex(RuntimeError, "legacy race"):
            gate.activate(self.new, NEW, FINGERPRINT)
        self.stop.assert_not_called()

    def test_repeated_revision_checks_without_restart(self):
        with patch.object(gate, "head", return_value=OLD):
            gate.deploy(OLD)
        self.check.assert_called_once_with(gate.LIVE, OLD)
        self.stop.assert_not_called()

    def test_reject_stale_after_preflight(self):
        with patch.object(gate, "head", side_effect=[NEW, OLD]), \
                patch.object(gate, "prepare", return_value=(self.new, FINGERPRINT)), \
                patch.object(gate, "candidate") as test:
            with self.assertRaisesRegex(RuntimeError, "main moved"):
                gate.deploy(NEW)
        test.assert_called_once()
        self.stop.assert_not_called()

    def test_reject_failed_preflight(self):
        with patch.object(gate, "head", return_value=NEW), \
                patch.object(gate, "prepare", return_value=(self.new, FINGERPRINT)), \
                patch.object(gate, "candidate", side_effect=RuntimeError("unhealthy")):
            with self.assertRaisesRegex(RuntimeError, "unhealthy"):
                gate.deploy(NEW)
        self.stop.assert_not_called()
        self.assertEqual(self.old, gate.CURRENT.resolve())

    def test_no_command_or_ref_accepted(self):
        for line in (b"main\n", b"activate\n", b"f"*39+b"\n", b"a"*40+b" extra\n", b"a"*41):
            with patch.object(gate.sys, "stdin", io.TextIOWrapper(io.BytesIO(line))), \
                    self.assertRaisesRegex(RuntimeError, "One revision"):
                gate.trigger()

    def test_no_symlink_backup(self):
        self.db.unlink()
        self.db.symlink_to(self.old / "server.mjs")
        with self.assertRaisesRegex(RuntimeError, "Unsafe database"):
            gate.activate(self.new, NEW, FINGERPRINT)
        self.assertEqual(self.old, gate.CURRENT.resolve())
        self.start.assert_called_once()


if __name__ == "__main__":
    unittest.main(verbosity=2)
