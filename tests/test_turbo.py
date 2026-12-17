"""Turbo (autofire): a held button repeats at the configured rate, independent of incoming reports."""
import asyncio
import tempfile
import unittest

from gamepad_remapd import constants as C
from gamepad_remapd.logic.profile import ProfileError, normalize_profile

from .fakes import ds4_report, drain
from .test_integration import Rig


def presses(ev, code=C.BTN_SOUTH):
    return [v for t, c, v in ev if t == C.EV_KEY and c == code]


class Turbo(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._td = tempfile.TemporaryDirectory()
        self.rig = Rig(self._td.name)
        await self.rig.start()
        self.dev = await self.rig.plug()

    async def asyncTearDown(self):
        await self.rig.stop()
        self._td.cleanup()

    async def profile(self, turbo):
        res = await self.rig.client.call("patch_profile", device="hidraw7", patch={"turbo": turbo})
        return res

    async def test_held_button_repeats_without_new_reports(self):
        await self.profile({"CROSS": 20})
        drain(self.rig.r)
        self.dev.inject(ds4_report(cross=True))     # ONE report; nothing else arrives
        await asyncio.sleep(0.5)
        ev = drain(self.rig.r)
        p = presses(ev)
        self.assertGreaterEqual(p.count(1), 5, p)
        self.assertGreaterEqual(p.count(0), 4, p)
        self.assertEqual(p[0], 1)
        self.dev.inject(ds4_report())               # release
        await asyncio.sleep(0.15)
        ev = drain(self.rig.r)
        self.assertEqual(presses(ev)[-1:] or [0], [0], "released")
        await asyncio.sleep(0.2)
        self.assertEqual(presses(drain(self.rig.r)), [], "nothing is toggled after the release")

    async def test_release_while_pressed_sends_release(self):
        await self.profile({"CROSS": 1})            # 0.5 s half period: still pressed
        drain(self.rig.r)
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.1)
        self.assertEqual(presses(drain(self.rig.r)), [1])
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.1)
        self.assertEqual(presses(drain(self.rig.r)), [0])

    async def test_profile_swap_stops_autofire(self):
        await self.profile({"CROSS": 20})
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.15)
        await self.profile({"CROSS": None})
        self.dev.inject(ds4_report(cross=True))     # reader re-binds: all released, then the plain press
        await asyncio.sleep(0.1)
        drain(self.rig.r)
        await asyncio.sleep(0.3)
        self.assertEqual(presses(drain(self.rig.r)), [], "no toggling any more")

    async def test_device_loss_stops_autofire(self):
        await self.profile({"CROSS": 20})
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.15)
        self.rig.present.clear()
        self.dev.unplug()
        await self.rig.wait_for(lambda: "hidraw7" not in self.rig.mgr.sessions)
        await asyncio.sleep(0.1)
        drain(self.rig.r)
        await asyncio.sleep(0.3)
        self.assertEqual(presses(drain(self.rig.r)), [], "a parked pad is not touched")


class TurboProfile(unittest.TestCase):
    def test_validation(self):
        self.assertEqual(normalize_profile({"turbo": {"CROSS": 12}})["turbo"], {"CROSS": 12.0})
        for bad in ({"CROSS": 0}, {"CROSS": 31}, {"CROSS": True}, {"CROSS": "5"}, [], {"CROSS": None}):
            with self.assertRaises(ProfileError):
                normalize_profile({"turbo": bad})
