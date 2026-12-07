import os
import tempfile
import unittest
from pathlib import Path

from gamepad_remapd.input.xusb_linux import reattach_orphans


def _w(p: Path, text: str) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


def make_pad(sys_root: Path, name="1-2", with_driver=False) -> None:
    dev = sys_root / name
    _w(dev / "idVendor", "045e")
    _w(dev / "idProduct", "028e")
    _w(dev / "busnum", "1")
    _w(dev / "devnum", "7")
    i = sys_root / f"{name}:1.0"
    _w(i / "bInterfaceClass", "ff")
    _w(i / "bInterfaceSubClass", "5d")
    _w(i / "bInterfaceProtocol", "01")
    _w(i / "bInterfaceNumber", "00")
    _w(i / "ep_81" / "bEndpointAddress", "81")
    _w(i / "ep_81" / "bmAttributes", "03")
    _w(i / "ep_81" / "wMaxPacketSize", "0020")
    if with_driver:
        (i / "driver").mkdir()


class FakeFs:
    log = []

    def open(self, path):
        FakeFs.log.append(("open", path))

    def connect(self, ifnum):
        FakeFs.log.append(("connect", ifnum))

    def close(self):
        FakeFs.log.append(("close",))


class Reattach(unittest.TestCase):
    def run_it(self, with_driver, skip=()):
        FakeFs.log = []
        with tempfile.TemporaryDirectory() as d:
            sys_root, dev_root = Path(d) / "sys", Path(d) / "dev"
            make_pad(sys_root, with_driver=with_driver)
            node = dev_root / "001" / "007"
            _w(node, "")
            os.chmod(node, 0o666)
            return reattach_orphans(tuple(skip) or (), sys_root=str(sys_root), dev_root=str(dev_root), fs_factory=FakeFs), str(node)

    def test_pad_without_driver_is_handed_back(self):
        done, node = self.run_it(with_driver=False)
        self.assertEqual(done, [node])
        self.assertIn(("connect", 0), FakeFs.log)

    def test_pad_with_a_driver_is_left_alone(self):
        done, _ = self.run_it(with_driver=True)
        self.assertEqual(done, [])
        self.assertEqual(FakeFs.log, [])


if __name__ == "__main__":
    unittest.main()
