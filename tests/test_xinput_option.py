"""Web UI switch "xpad / direct USB": saving one key of daemon.json, system_info and the restart plan."""
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from gamepad_remapd import config as C
from gamepad_remapd.core import sysops


class SetOption(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cfg = C.DaemonConfig(config_dir=Path(self.tmp.name))
        self.path = Path(self.tmp.name) / "daemon.json"

    def test_creates_file_and_loads_back(self):
        r = sysops.set_option(self.cfg, "xinput_backend", "usb")
        self.assertEqual(r, {"key": "xinput_backend", "value": "usb", "restart_required": True})
        self.assertEqual(C.load_config(config_dir=self.cfg.config_dir).xinput_backend, "usb")

    def test_keeps_other_keys_and_comments(self):
        self.path.write_text(json.dumps({"_comment": "mine", "web_port": 9000, "language": "uk"}), encoding="utf-8")
        sysops.set_option(self.cfg, "xinput_backend", "usb")
        raw = json.loads(self.path.read_text(encoding="utf-8"))
        self.assertEqual(raw, {"_comment": "mine", "web_port": 9000, "language": "uk", "xinput_backend": "usb"})
        self.assertFalse(self.path.with_name("daemon.json.tmp").exists())

    def test_same_value_needs_no_restart(self):
        self.assertFalse(sysops.set_option(self.cfg, "xinput_backend", "evdev")["restart_required"])

    def test_rejects_unknown_key_and_value(self):
        with self.assertRaises(ValueError):
            sysops.set_option(self.cfg, "web_port", 1)
        with self.assertRaises(ValueError):
            sysops.set_option(self.cfg, "xinput_backend", "libusb")
        self.assertFalse(self.path.exists())

    def test_broken_json_is_not_overwritten(self):
        self.path.write_text("{ nope", encoding="utf-8")
        with self.assertRaises(ValueError):
            sysops.set_option(self.cfg, "xinput_backend", "usb")
        self.assertEqual(self.path.read_text(encoding="utf-8"), "{ nope")

    def test_system_info_shows_active_and_saved(self):
        sysops.set_option(self.cfg, "xinput_backend", "usb")
        info = sysops.system_info(self.cfg)["xinput_backend"]
        self.assertEqual((info["active"], info["saved"]), ("evdev", "usb"))
        self.assertIsInstance(info["denied"], list)


class RestartPlan(unittest.TestCase):
    def plan(self, stdout, pid=42):
        return sysops.restart_plan(pid, runner=lambda *a, **k: SimpleNamespace(returncode=0, stdout=stdout))

    def test_user_service_can_restart(self):
        p = self.plan("42\n")
        self.assertTrue(p["can"])
        self.assertEqual(p["argv"], ["systemctl", "--user", "restart", "gamepad-remapd.service"])

    def test_not_the_service_gives_a_hint(self):
        p = self.plan("999\n")
        self.assertFalse(p["can"])
        self.assertIn("systemctl --user restart", p["hint"])

    def test_no_systemctl(self):
        def boom(*a, **k):
            raise OSError("no systemctl")
        self.assertFalse(sysops.restart_plan(1, runner=boom)["can"])


if __name__ == "__main__":
    unittest.main()


class UsbDenied(unittest.TestCase):
    """"usb" without access to the node must be visible (it silently used xpad before)."""

    def test_denied_nodes_are_listed(self):
        import os
        from gamepad_remapd.input import xusb_linux as x
        with tempfile.TemporaryDirectory() as t:
            def w(rel, text):
                p = Path(t) / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(text)
            w("1-2:1.0/bInterfaceClass", "ff\n"); w("1-2:1.0/bInterfaceSubClass", "5d\n"); w("1-2:1.0/bInterfaceProtocol", "01\n")
            w("1-2:1.0/bInterfaceNumber", "00\n"); w("1-2:1.0/ep_81/bEndpointAddress", "81\n"); w("1-2:1.0/ep_81/bmAttributes", "03\n")
            w("1-2:1.0/ep_81/wMaxPacketSize", "0020\n")
            w("1-2/idVendor", "045e\n"); w("1-2/idProduct", "028e\n"); w("1-2/busnum", "1\n"); w("1-2/devnum", "7\n")
            self.assertEqual(x.enumerate_xusb(t, "/dev/bus/usb", access=lambda p, m: False), [])
            self.assertEqual(x.DENIED, ["045e:028e /dev/bus/usb/001/007"])
            self.assertEqual(len(x.enumerate_xusb(t, "/dev/bus/usb", access=lambda p, m: True)), 1)
            self.assertEqual(x.DENIED, [])
