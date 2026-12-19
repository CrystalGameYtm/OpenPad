"""Windows hiding through HidHide: the commands are checked with a fake HidHideCLI (no Windows needed)."""
import subprocess
import unittest

from gamepad_remapd.input import hide_windows as hw

P = "\\\\?\\HID#VID_054C&PID_05C4&MI_00#7&aa&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"
IP = "HID\\VID_054C&PID_05C4&MI_00\\7&aa&0&0000"


class FakeCli:
    def __init__(self, rc=None, listed=""):
        self.calls, self.rc, self.listed = [], rc or {}, listed

    def __call__(self, argv, **kw):
        self.calls.append(argv[1:])
        if argv[1] == "--dev-list":
            return subprocess.CompletedProcess(argv, 0, self.listed, "")
        rc = self.rc.get(argv[1], 0)
        return subprocess.CompletedProcess(argv, rc, "", "access denied" if rc else "")


def hider(fake, admin=True, cli="C:\\HidHideCLI.exe"):
    return hw.WinHider(cli=cli, runner=fake, admin=lambda: admin, python_exe="C:\\py\\python.exe")


class WinHiderTests(unittest.TestCase):
    def test_hide_and_release(self):
        f = FakeCli()
        h = hider(f)
        r = h.apply([P, P])
        self.assertEqual((r.mode, r.nodes, r.failed), ("hidden", [IP], []))
        self.assertEqual(f.calls[1:], [["--app-reg", "C:\\py\\python.exe"], ["--dev-hide", IP], ["--cloak-on"]])
        h.release()
        self.assertEqual(f.calls[-1], ["--dev-unhide", IP])

    def test_a_device_the_user_hid_himself_stays_hidden(self):
        f = FakeCli(listed=IP + "\n")
        h = hider(f)
        h.apply([P])
        h.release()
        self.assertNotIn(["--dev-unhide", IP], f.calls)

    def test_not_administrator(self):
        f = FakeCli()
        r = hider(f, admin=False).apply([P])
        self.assertEqual(r.mode, "denied")
        self.assertIn("administrator", r.failed[0])
        self.assertEqual(f.calls, [])

    def test_hidhide_missing(self):
        r = hw.WinHider(cli=None, runner=FakeCli(), admin=lambda: True)
        r.cli = None
        res = r.apply([P])
        self.assertEqual(res.mode, "denied")
        self.assertIn("not installed", res.failed[0])

    def test_cli_failure_is_reported(self):
        r = hider(FakeCli(rc={"--cloak-on": 5})).apply([P])
        self.assertEqual(r.mode, "denied")
        self.assertIn("--cloak-on", r.failed[0])

    def test_find_cli_in_program_files(self):
        import os
        want = os.path.join("C:\\PF", "Nefarius Software Solutions\\HidHide\\x64", "HidHideCLI.exe")
        self.assertEqual(hw.find_cli(env={"ProgramFiles": "C:\\PF"}, which=lambda n: None, exists=lambda p: p == want), want)
        self.assertIsNone(hw.find_cli(env={}, which=lambda n: None, exists=lambda p: False))
        self.assertEqual(hw.find_cli(env={}, which=lambda n: "X:\\HidHideCLI.exe", exists=lambda p: False), "X:\\HidHideCLI.exe")

    def test_venv_launcher_and_base_interpreter_are_both_allowed(self):
        from unittest import mock
        from gamepad_remapd.tools import hidhide
        with mock.patch.object(hidhide.sys, "executable", "C:\\venv\\Scripts\\python.exe"), \
                mock.patch.object(hidhide.sys, "_base_executable", "C:\\Py313\\python.exe", create=True):
            self.assertEqual(hidhide.python_exes(), ["C:\\venv\\Scripts\\python.exe", "C:\\Py313\\python.exe"])


if __name__ == "__main__":
    unittest.main()
