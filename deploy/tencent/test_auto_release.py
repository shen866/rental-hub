import fcntl
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import auto_release as app


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "releases").mkdir()
        paths = patch.multiple(app, HOME=self.root, BASE=self.root,
                               STATE=self.root / "state", STAMP=self.root / "stamp")
        paths.start()
        self.addCleanup(paths.stop)
        for name, default in [("ready", True), ("deploy", 1)]:
            mock = patch.object(app, name, return_value=default)
            setattr(self, name, mock.start())
            self.addCleanup(mock.stop)

    def test_new_head_restarts_wait_and_ci_does_not_consume_attempts(self):
        app.poll("a", 0)
        app.poll("b", 299)
        app.poll("b", 598)
        self.ready.assert_not_called()
        self.ready.return_value = False
        app.poll("b", 599)
        self.ready.assert_called_once_with("b")
        self.deploy.assert_not_called()
        self.assertEqual(app.json.loads(app.STATE.read_text())["attempts"], 0)

    def test_busy_backup_and_retry_limit(self):
        app.poll("a", 0)
        with (self.root / ".release.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            app.poll("a", 300)
            self.deploy.assert_not_called()
        for now in range(301, 305):
            with self.assertRaises(SystemExit):
                app.poll("a", now)
        app.poll("a", 305)
        self.assertEqual(self.deploy.call_count, 4)
        app.poll("b", 306)
        with self.assertRaises(SystemExit):
            app.poll("b", 606)
        self.deploy.assert_called_with("b")

    def test_lock_taken_after_preflight_preserves_last_retry(self):
        app.poll("a", 0)
        self.deploy.side_effect = [1, 1, 1, 75, 1]
        for now in range(300, 303):
            with self.assertRaises(SystemExit):
                app.poll("a", now)
        app.poll("a", 303)
        self.assertEqual(app.json.loads(app.STATE.read_text())["attempts"], 3)
        self.assertFalse(app.STAMP.exists())
        with self.assertRaises(SystemExit) as failed:
            app.poll("a", 304)
        self.assertEqual(failed.exception.code, 1)
        app.poll("a", 305)
        self.assertEqual(self.deploy.call_count, 5)
        self.assertEqual(app.json.loads(app.STATE.read_text())["attempts"], 4)

    def test_success_then_manual_rollback(self):
        old, new = [self.root / "releases" / f"local.{sha * 8}" for sha in "ab"]
        for directory, sha in [(old, "a"), (new, "b")]:
            directory.mkdir()
            (directory / "revision").write_text(sha)
        state = self.root / "releases.state"
        state.write_text(str(old))
        app.STAMP.write_text("a")
        app.poll("b", 0)
        self.deploy.return_value = 0
        state.write_text(f"{new}\n{old}\n")
        app.poll("b", 300)
        state.write_text(str(old))
        app.poll("b", 600)
        self.deploy.assert_called_once_with("b")
        self.assertEqual(app.json.loads(app.STATE.read_text())["history"], [new.name, old.name])

    def test_prune_protects_rollback_shared_images_and_unmanaged_versions(self):
        dirs = [self.root / "releases" / f"local.{n:08d}" for n in range(8)]
        for directory in dirs:
            directory.mkdir()
        (self.root / "releases.state").write_text(f"{dirs[0]}\n{dirs[4]}\n")
        (dirs[7] / "images.env").write_text(f"API_IMAGE=rental-hub/api:{dirs[5].name}\n")
        history = [directory.name for directory in dirs[:7]]
        with patch.object(app.subprocess, "check_output", return_value="id"), \
                patch.object(app.subprocess, "run") as run:
            app.prune(history)
        self.assertEqual(run.call_count, 2)
        self.assertEqual([d for d in dirs if not d.exists()], [dirs[6]])
        self.assertEqual(history, [directory.name for directory in dirs[:6]])
