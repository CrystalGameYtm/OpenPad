"""The virtual gamepad survives a short disappearance of the physical one (a 2.4G radio drop), games do not see an unplug."""
import asyncio
import tempfile
import unittest

from gamepad_remapd import constants as C
from gamepad_remapd.config import ConfigError, load_config

from .fakes import ds4_info, ds4_report, wait_frames
from .test_integration import Rig


class Hold(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._td = tempfile.TemporaryDirectory()
        self.rig = Rig(self._td.name)
        self.pads = []
        orig = self.rig._output

        def counting(kind, name=None, uinput_path=None):
            pad = orig(kind, name=name, uinput_path=uinput_path)
            self.pads.append(pad)
            return pad
        self.rig._output = counting

    async def start(self, hold):
        self.rig.cfg.virtual_hold_s = hold
        await self.rig.start()

    async def asyncTearDown(self):
        await self.rig.stop()
        self._td.cleanup()

    async def unplug(self, dev):
        self.rig.present.clear()
        dev.unplug()
        await self.rig.wait_for(lambda: "hidraw7" not in self.rig.mgr.sessions)
        await asyncio.sleep(0.3)                    # a few scans: the failure record of the id is gone

    async def test_pad_is_kept_and_reused_when_the_device_returns(self):
        await self.start(5.0)
        dev = await self.rig.plug()
        await self.unplug(dev)
        self.assertEqual(len(self.pads), 1)
        self.assertEqual(len(self.rig.mgr._parked), 1)          # the game still sees its controller
        dev2 = await self.rig.plug()
        self.assertEqual(len(self.pads), 1, "no second virtual pad was created")
        self.assertEqual(self.rig.mgr._parked, {})
        self.assertTrue(self.rig.mgr.sessions["hidraw7"].reused)
        wait_frames(self.rig.r, 1)                              # drain what was written so far
        dev2.inject(ds4_report(cross=True))
        ev = [e for f in wait_frames(self.rig.r, 1) for e in f]
        self.assertIn((C.EV_KEY, C.BTN_SOUTH, 1), ev, "the reused pad works")

    async def test_buttons_are_released_while_waiting(self):
        await self.start(5.0)
        dev = await self.rig.plug()
        dev.inject(ds4_report(cross=True))
        wait_frames(self.rig.r, 1)
        await self.unplug(dev)
        ev = [e for f in wait_frames(self.rig.r, 1) for e in f]
        self.assertIn((C.EV_KEY, C.BTN_SOUTH, 0), ev)

    async def test_pad_is_removed_when_the_device_does_not_return(self):
        await self.start(0.2)
        dev = await self.rig.plug()
        await self.unplug(dev)
        await self.rig.wait_for(lambda: not self.rig.mgr._parked, 2.0)
        self.assertLess(self.pads[0]._fd, 0, "the virtual device was destroyed")

    async def test_zero_turns_it_off(self):
        await self.start(0)
        dev = await self.rig.plug()
        await self.unplug(dev)
        self.assertEqual(self.rig.mgr._parked, {})
        await self.rig.plug()
        self.assertEqual(len(self.pads), 2)

    async def test_stop_destroys_parked_pads(self):
        await self.start(30.0)
        dev = await self.rig.plug()
        await self.unplug(dev)
        self.assertEqual(len(self.rig.mgr._parked), 1)
        await self.rig.mgr.stop()
        self.assertEqual(self.rig.mgr._parked, {})
        self.assertLess(self.pads[0]._fd, 0)


class HoldConfig(unittest.TestCase):
    def test_validation(self):
        import json
        from pathlib import Path
        for bad in (-1, 301, True, "5"):
            with tempfile.TemporaryDirectory() as d:
                p = Path(d) / "daemon.json"
                p.write_text(json.dumps({"virtual_hold_s": bad}))
                with self.assertRaises(ConfigError):
                    load_config(p, config_dir=Path(d))
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "daemon.json"
            p.write_text(json.dumps({"virtual_hold_s": 0}))
            self.assertEqual(load_config(p, config_dir=Path(d)).virtual_hold_s, 0)
