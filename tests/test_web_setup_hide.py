"""Hiding setup from the Web UI: the pkexec command, the hand-over to the service, the sysops wrapper."""
import unittest
from types import SimpleNamespace

from gamepad_remapd.config import DaemonConfig
from gamepad_remapd.core import sysops
from gamepad_remapd.tools import setup_hide as sh


class PkexecArgv(unittest.TestCase):
    def test_setup(self):
        a = sh.pkexec_argv("04b4", "2412", daemon_pid=77, config_dir="/c", python="/usr/bin/python3", home="/home/u")
        self.assertEqual(a[0], "pkexec")
        self.assertEqual(a[1:4], ["env", "HOME=/home/u", "/usr/bin/python3"])
        self.assertIn("setup-hide", a)
        self.assertEqual(a[a.index("--hide") + 1], "04b4:2412")
        self.assertIn("--service", a)
        self.assertEqual(a[a.index("--handover") + 1], "77")
        self.assertLess(a.index("--config-dir"), a.index("setup-hide"))     # a global option goes before the subcommand

    def test_uninstall_has_no_hide_or_handover(self):
        a = sh.pkexec_argv("", "", daemon_pid=1, config_dir="/c", uninstall=True, home="/h")
        self.assertEqual(a[-2:], ["setup-hide", "--uninstall"])

    def test_vid_pid_are_validated(self):
        for bad in ("zz", "04b4; rm -rf /", "", "12345"):
            with self.assertRaises(ValueError):
                sh.pkexec_argv(bad, "2412", daemon_pid=1, config_dir="/c")
            with self.assertRaises(ValueError):
                sh.pkexec_argv("04b4", bad, daemon_pid=1, config_dir="/c")

    def test_handover_waits_for_pid_then_starts_the_service(self):
        a = sh.handover_argv(4321)
        self.assertEqual(a[:2], ["sh", "-c"])
        self.assertIn("kill -0 4321", a[2])
        self.assertIn("kill -KILL 4321", a[2])          # a daemon hung in its shutdown does not stall the handover
        self.assertTrue(a[2].rstrip().endswith("systemctl start gamepad-remapd.service"))
        with self.assertRaises(ValueError):
            sh.handover_argv("1; reboot")

    def test_plan_start_now(self):
        kw = dict(user="u", uid=1000, service=True, python="/py")
        _, now = sh.plan([("04b4", "2412", "x")], [("04b4", "2412", "x")], **kw)
        _, later = sh.plan([("04b4", "2412", "x")], [("04b4", "2412", "x")], start_now=False, **kw)
        self.assertIn(["systemctl", "enable", "--now", "gamepad-remapd.service"], now)
        self.assertIn(["systemctl", "enable", "gamepad-remapd.service"], later)


class SysopsSetupHide(unittest.TestCase):
    cfg = DaemonConfig()

    def test_success_requests_handover(self):
        seen = []

        def run(argv, **k):
            seen.append(argv)
            return SimpleNamespace(returncode=0, stdout="written x\n", stderr="")
        r = sysops.setup_hide(self.cfg, "04b4", "2412", runner=run, which=lambda n: "/usr/bin/pkexec", daemon_pid=9)
        self.assertTrue(r["ok"])
        self.assertTrue(r["handover"])
        self.assertIn("written x", r["text"])
        self.assertEqual(seen[0][0], "pkexec")
        self.assertEqual(seen[0][seen[0].index("--handover") + 1], "9")

    def test_cancelled_dialog_is_reported_and_does_not_restart(self):
        r = sysops.setup_hide(self.cfg, "04b4", "2412", runner=lambda *a, **k: SimpleNamespace(returncode=126, stdout="", stderr=""),
                              which=lambda n: "/x")
        self.assertFalse(r["ok"])
        self.assertFalse(r["handover"])
        self.assertIn("terminal", r["text"])

    def test_uninstall_never_restarts_the_daemon(self):
        r = sysops.setup_hide(self.cfg, uninstall=True, runner=lambda *a, **k: SimpleNamespace(returncode=0, stdout="", stderr=""),
                              which=lambda n: "/x")
        self.assertTrue(r["ok"])
        self.assertFalse(r["handover"])

    def test_without_pkexec_a_terminal_command_is_suggested(self):
        with self.assertRaises(ValueError) as cm:
            sysops.setup_hide(self.cfg, "04b4", "2412", which=lambda n: None)
        self.assertIn("setup-hide --hide 04b4:2412", str(cm.exception))


if __name__ == "__main__":
    unittest.main()
