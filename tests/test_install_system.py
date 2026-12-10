"""Release-based installation: the files shipped inside the package and the install-system / install-service steps."""
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from gamepad_remapd.tools import install_system as ins


class Shipped(unittest.TestCase):
    def test_all_data_files_exist(self):
        for src, _ in ins.SYSTEM_FILES:
            self.assertTrue((ins.DATA / src).is_file(), src)
        self.assertTrue((ins.DATA / ins.UNIT_NAME).is_file())

    def test_rules_cover_uinput_and_xusb(self):
        t = (ins.DATA / "70-gamepad-remapd.rules").read_text()
        self.assertIn('KERNEL=="uinput"', t)
        self.assertIn("ff5d01", t)


class InstallSystem(unittest.TestCase):
    def run_it(self, user="alice", fail=()):
        calls = []

        def runner(argv, **k):
            calls.append(argv)
            return SimpleNamespace(returncode=1 if argv[0] in fail else 0)
        root = Path(tempfile.mkdtemp())
        out = []
        rc = ins.install_system(user, root=root, runner=runner, out=out.append)
        return rc, root, calls, out

    def test_writes_files_and_runs_steps(self):
        rc, root, calls, _ = self.run_it()
        self.assertEqual(rc, 0)
        for _, dst in ins.SYSTEM_FILES:
            self.assertTrue((root / dst).is_file())
        self.assertIn(["modprobe", "uinput"], calls)
        self.assertIn(["usermod", "-aG", "input", "alice"], calls)
        self.assertIn(["udevadm", "control", "--reload"], calls)
        self.assertNotIn(["groupadd", "--system", "input"], calls)       # the group exists (getent succeeded)

    def test_creates_missing_group(self):
        _, _, calls, _ = self.run_it(fail=("getent",))
        self.assertIn(["groupadd", "--system", "input"], calls)

    def test_failed_modprobe_is_a_warning_only(self):
        rc, _, _, out = self.run_it(fail=("modprobe",))
        self.assertEqual(rc, 0)
        self.assertTrue(any("uinput" in o for o in out))

    def test_user_name_is_validated(self):
        for bad in ("a b", "x; rm -rf /", "-evil", "A$"):
            with self.assertRaises(ValueError):
                ins.install_system(bad, root=Path(tempfile.mkdtemp()), runner=lambda *a, **k: SimpleNamespace(returncode=0), out=lambda *_: None)

    def test_uninstall_removes_the_files(self):
        _, root, _, _ = self.run_it()
        ins.uninstall_system(root=root, runner=lambda *a, **k: SimpleNamespace(returncode=0), out=lambda *_: None)
        for _, dst in ins.SYSTEM_FILES:
            self.assertFalse((root / dst).exists())


class UserService(unittest.TestCase):
    def test_unit_uses_the_given_executable(self):
        t = ins.unit_text("/home/u/.local/share/gamepad-remapd/venv/bin/gamepad-remapd")
        self.assertIn("ExecStart=/home/u/.local/share/gamepad-remapd/venv/bin/gamepad-remapd serve", t)
        self.assertNotIn("{exe}", t)

    def test_install_and_remove(self):
        home = Path(tempfile.mkdtemp())
        calls = []

        def runner(argv, **k):
            calls.append(argv)
            return SimpleNamespace(returncode=0)
        self.assertEqual(ins.install_service(start=True, home=home, runner=runner, out=lambda *_: None), 0)
        unit = home / ".config/systemd/user" / ins.UNIT_NAME
        self.assertTrue(unit.is_file())
        self.assertIn(["systemctl", "--user", "enable", "--now", ins.UNIT_NAME], calls)
        ins.uninstall_service(home=home, runner=runner, out=lambda *_: None)
        self.assertFalse(unit.exists())

    def test_no_start(self):
        calls = []
        ins.install_service(start=False, home=Path(tempfile.mkdtemp()),
                            runner=lambda argv, **k: (calls.append(argv), SimpleNamespace(returncode=0))[1], out=lambda *_: None)
        self.assertIn(["systemctl", "--user", "enable", ins.UNIT_NAME], calls)


if __name__ == "__main__":
    unittest.main()


class AlreadyRunning(unittest.TestCase):
    def test_second_daemon_gets_a_friendly_message_not_a_traceback(self):
        import io
        import contextlib
        from unittest import mock
        from gamepad_remapd import cli
        from gamepad_remapd.ipc.protocol import DaemonAlreadyRunning
        err = io.StringIO()
        with mock.patch("gamepad_remapd.daemon.run_all", side_effect=DaemonAlreadyRunning("x")), \
                mock.patch.object(cli, "_maybe_regroup", return_value=None), \
                mock.patch.object(cli, "_cfg", return_value=None), contextlib.redirect_stderr(err):
            rc = cli.cmd_serve(SimpleNamespace(privileged=False))
        self.assertEqual(rc, cli.EXIT_ALREADY_RUNNING)
        self.assertIn("gamepad-remapd link", err.getvalue())
        self.assertIn("systemctl --user stop gamepad-remapd", err.getvalue())


class StaleFiles(unittest.TestCase):
    def test_missing_outdated_and_current(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            self.assertEqual(len(ins.stale_files(root)), len(ins.SYSTEM_FILES))      # nothing installed
            ins.install_system(None, root=root, runner=lambda *a, **k: SimpleNamespace(returncode=0), out=lambda *_: None)
            self.assertEqual(ins.stale_files(root), [])
            rules = root / ins.SYSTEM_FILES[0][1]
            rules.write_text("# old version\n")
            self.assertEqual(ins.stale_files(root), ["/" + ins.SYSTEM_FILES[0][1]])
