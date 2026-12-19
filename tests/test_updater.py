"""`gamepad-remapd update`: choosing the release and installing it (network and pip are replaced by fakes)."""
import json
import unittest
from types import SimpleNamespace

from gamepad_remapd.tools import updater as up


def fake_fetch(version, calls=None):
    name = f"gamepad_remapd-{version}-py3-none-any.whl"

    def fetch(url, accept=None):
        if calls is not None:
            calls.append(url)
        if url.startswith("https://api.github.com"):
            return json.dumps({"assets": [{"name": "install.sh", "browser_download_url": "x"},
                                          {"name": name, "browser_download_url": "https://dl/" + name.replace("+", "%2B")}]}).encode()
        return b"wheel-bytes"
    return fetch


class Pure(unittest.TestCase):
    def test_channel(self):
        self.assertEqual(up.channel_of("0.2.0.dev7+gf05cdc5"), "canary")
        self.assertEqual(up.channel_of("0.2.0"), "stable")

    def test_ordering(self):
        k = up.version_key
        self.assertLess(k("0.2.0"), k("0.2.1"))
        self.assertLess(k("0.2.9"), k("0.10.0"))
        self.assertLess(k("1.0.0"), k("1.0.1"))
        self.assertLess(k("0.3.0.dev4"), k("0.3.0"))     # a development build is older than its release

    def test_is_newer(self):
        self.assertTrue(up.is_newer("0.2.0", "0.2.1", "stable"))
        self.assertFalse(up.is_newer("0.2.1", "0.2.1", "stable"))
        self.assertFalse(up.is_newer("0.3.0", "0.2.1", "stable"))
        self.assertTrue(up.is_newer("0.2.0.dev7+gaaa", "0.2.0.dev8+gbbb", "canary"))
        self.assertFalse(up.is_newer("0.2.0.dev8+gbbb", "0.2.0.dev8+gbbb", "canary"))

    def test_find_release_urls(self):
        calls = []
        v, name, url = up.find_release("canary", fake_fetch("0.2.0.dev8+gbbb", calls))
        self.assertEqual((v, name), ("0.2.0.dev8+gbbb", "gamepad_remapd-0.2.0.dev8+gbbb-py3-none-any.whl"))
        self.assertTrue(calls[0].endswith("/releases/tags/canary"))
        up.find_release("stable", fake_fetch("0.2.1"), repo="a/b")


class Update(unittest.TestCase):
    def run_update(self, current, new, channel=None, check=False, pip_rc=(0,), fetch=None, prefix="/venv"):
        out, cmds = [], []
        rcs = list(pip_rc)
        orig = up.installed_version
        up.installed_version = lambda: current
        try:
            def runner(cmd, check=False):
                cmds.append(cmd)
                return SimpleNamespace(returncode=rcs.pop(0) if "pip" in cmd and rcs else 0)
            code = up.update(channel, check, fetch or fake_fetch(new), runner, out.append, python="/venv/bin/python", prefix=prefix)
        finally:
            up.installed_version = orig
        return code, "\n".join(out), cmds

    def test_up_to_date(self):
        code, text, cmds = self.run_update("0.2.1", "0.2.1")
        self.assertEqual(code, 0)
        self.assertIn("Already up to date", text)
        self.assertEqual(cmds, [])

    def test_check_only_installs_nothing(self):
        code, text, cmds = self.run_update("0.2.0", "0.2.1", check=True)
        self.assertEqual(code, 0)
        self.assertIn("New version: 0.2.1", text)
        self.assertEqual(cmds, [])

    def test_installs_and_restarts(self):
        code, text, cmds = self.run_update("0.2.0", "0.2.1")
        self.assertEqual(code, 0)
        pip = cmds[0]
        self.assertEqual(pip[:3], ["/venv/bin/python", "-m", "pip"])
        self.assertIn("gamepad_remapd[web,speed] @ file://", pip[-1])
        self.assertIn(["systemctl", "--user", "try-restart", "gamepad-remapd.service"], cmds)

    def test_plus_in_canary_wheel_name_is_encoded(self):
        code, _, cmds = self.run_update("0.2.0.dev7+gaaa", "0.2.0.dev8+gbbb")
        self.assertEqual(code, 0)
        self.assertIn("0.2.0.dev8%2Bgbbb", cmds[0][-1])

    def test_falls_back_without_speed_extra(self):
        code, text, cmds = self.run_update("0.2.0", "0.2.1", pip_rc=(1, 0))
        self.assertEqual(code, 0)
        self.assertIn("gamepad_remapd[web] @", cmds[1][-1])
        self.assertIn("optional speed-up", text)

    def test_pip_failure_keeps_old_version(self):
        code, text, cmds = self.run_update("0.2.0", "0.2.1", pip_rc=(1, 1))
        self.assertEqual(code, 1)
        self.assertIn("unchanged", text)
        self.assertFalse(any("systemctl" in c[0] for c in cmds))

    def test_network_error(self):
        def boom(url, accept=None):
            raise OSError("offline")
        code, text, _ = self.run_update("0.2.0", "x", fetch=boom)
        self.assertEqual(code, 1)
        self.assertIn("offline", text)

    def test_not_installed_by_the_installer(self):
        import sys
        code, text, cmds = self.run_update("0.2.0", "0.2.1", prefix=sys.base_prefix)
        self.assertEqual(code, 1)
        self.assertEqual(cmds, [])


if __name__ == "__main__":
    unittest.main()


class SystemFilesHint(unittest.TestCase):
    def test_hint_when_files_are_outdated(self):
        out = []
        up._check_system_files(lambda cmd, check=False: SimpleNamespace(returncode=1), out.append, "/venv/bin/python")
        self.assertIn("install-system", out[0])
        out.clear()
        up._check_system_files(lambda cmd, check=False: SimpleNamespace(returncode=0), out.append, "/venv/bin/python")
        self.assertEqual(out, [])


class RefreshUserUnit(unittest.TestCase):
    def test_outdated_user_unit_is_rewritten(self):
        import tempfile
        from pathlib import Path
        from unittest import mock
        from gamepad_remapd.tools import install_system as ins, updater
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "gamepad-remapd.service"
            p.write_text("[Service]\nExecStart=old\n")
            calls, msgs = [], []
            with mock.patch.object(ins, "user_unit_path", return_value=p):
                updater._refresh_user_unit(lambda *a, **k: calls.append(a[0]), msgs.append)
            self.assertEqual(p.read_text(), ins.unit_text())
            self.assertIn(["systemctl", "--user", "daemon-reload"], calls)
            self.assertTrue(msgs)
            with mock.patch.object(ins, "user_unit_path", return_value=p):    # already current: silent
                calls.clear(); msgs.clear()
                updater._refresh_user_unit(lambda *a, **k: calls.append(a[0]), msgs.append)
            self.assertEqual((calls, msgs), ([], []))


class WindowsLauncher(unittest.TestCase):
    def test_launcher_detection(self):
        from unittest import mock
        with mock.patch.object(up.os, "name", "nt"):
            with mock.patch.object(up.sys, "argv", ["C:\\venv\\Scripts\\gamepad-remapd.exe", "update"]):
                self.assertTrue(up.started_through_launcher())
            with mock.patch.object(up.sys, "argv", ["C:\\venv\\Lib\\site-packages\\gamepad_remapd\\__main__.py", "update"]):
                self.assertFalse(up.started_through_launcher())
        with mock.patch.object(up.os, "name", "posix"):
            self.assertFalse(up.started_through_launcher())

    def test_update_is_relaunched_in_a_new_window(self):
        from unittest import mock
        calls, out = [], []
        with mock.patch.object(up, "started_through_launcher", return_value=True), \
                mock.patch.object(up, "relaunch_detached", side_effect=lambda a: calls.append(a)):
            rc = up.update("canary", False, out=out.append, prefix="/venv")
        self.assertEqual((rc, calls), (0, [["--canary"]]))

    def test_relaunch_command(self):
        seen = []
        up.relaunch_detached(["--canary"], python="C:\\v\\python.exe", popen=lambda argv, **kw: seen.append(argv))
        self.assertEqual(seen[0][:2], ["cmd", "/c"])
        self.assertIn("-m gamepad_remapd update --canary & pause", seen[0][2])
