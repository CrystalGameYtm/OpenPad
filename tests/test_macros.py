"""Macros: a button runs a timed sequence of presses; modes once / hold / toggle."""
import asyncio
import tempfile
import unittest

from gamepad_remapd import constants as C
from gamepad_remapd.logic.profile import ProfileError, normalize_profile

from .fakes import ds4_report, drain
from .test_integration import Rig


def keys(ev):
    return [(c, v) for t, c, v in ev if t == C.EV_KEY]


class Macros(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._td = tempfile.TemporaryDirectory()
        self.rig = Rig(self._td.name)
        await self.rig.start()
        self.dev = await self.rig.plug()

    async def asyncTearDown(self):
        await self.rig.stop()
        self._td.cleanup()

    async def macro(self, mode, steps):
        await self.rig.client.call("patch_profile", device="hidraw7",
                                   patch={"macros": {"CROSS": {"mode": mode, "steps": steps}}})
        drain(self.rig.r)

    async def test_once_runs_to_the_end_and_ignores_the_source_mapping(self):
        await self.macro("once", [{"tap": "B", "hold": 30}, {"wait": 30}, {"tap": "Y", "hold": 30}])
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.4)
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.1)
        k = keys(drain(self.rig.r))
        self.assertEqual(k, [(C.BTN_EAST, 1), (C.BTN_EAST, 0), (C.BTN_WEST, 1), (C.BTN_WEST, 0)], k)

    async def test_hold_loops_and_stops_on_release_with_buttons_up(self):
        await self.macro("hold", [{"down": "B"}, {"wait": 40}, {"up": "B"}, {"wait": 40}])
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.35)
        k = keys(drain(self.rig.r))
        self.assertGreaterEqual(k.count((C.BTN_EAST, 1)), 3, k)
        self.dev.inject(ds4_report(cross=True))      # still held; keeps running
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.15)
        drain(self.rig.r)
        await asyncio.sleep(0.25)
        self.assertEqual(keys(drain(self.rig.r)), [], "stopped")

    async def test_release_in_the_middle_of_a_pressed_step_releases_the_target(self):
        await self.macro("hold", [{"down": "B"}, {"wait": 2000}, {"up": "B"}])
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.1)
        self.assertEqual(keys(drain(self.rig.r)), [(C.BTN_EAST, 1)])
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.1)
        self.assertEqual(keys(drain(self.rig.r)), [(C.BTN_EAST, 0)])

    async def test_toggle(self):
        await self.macro("toggle", [{"tap": "B", "hold": 20}, {"wait": 20}])
        self.dev.inject(ds4_report(cross=True))
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.3)
        self.assertGreaterEqual(keys(drain(self.rig.r)).count((C.BTN_EAST, 1)), 3)
        self.dev.inject(ds4_report(cross=True))      # second press stops it
        self.dev.inject(ds4_report())
        await asyncio.sleep(0.15)
        drain(self.rig.r)
        await asyncio.sleep(0.2)
        self.assertEqual(keys(drain(self.rig.r)), [])

    async def test_once_is_not_restarted_while_running(self):
        await self.macro("once", [{"tap": "B", "hold": 100}])
        for _ in range(3):
            self.dev.inject(ds4_report(cross=True))
            self.dev.inject(ds4_report())
        await asyncio.sleep(0.4)
        self.assertEqual(keys(drain(self.rig.r)), [(C.BTN_EAST, 1), (C.BTN_EAST, 0)])

    async def test_profile_swap_stops_a_macro(self):
        await self.macro("hold", [{"down": "B"}, {"wait": 30}, {"up": "B"}, {"wait": 30}])
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.15)
        await self.rig.client.call("patch_profile", device="hidraw7", patch={"macros": {"CROSS": None}})
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.1)
        drain(self.rig.r)
        await asyncio.sleep(0.2)
        self.assertEqual([k for k in keys(drain(self.rig.r)) if k[0] == C.BTN_EAST], [])


class MacroProfile(unittest.TestCase):
    def test_validation(self):
        ok = {"CROSS": {"mode": "hold", "steps": [{"tap": "A"}, {"wait": 20}]}}
        self.assertEqual(normalize_profile({"macros": ok})["macros"]["CROSS"]["steps"][0], {"tap": ["A"], "hold": 30})
        bad = [
            {"CROSS": {"steps": []}},
            {"CROSS": {"mode": "loop", "steps": [{"wait": 5}]}},
            {"CROSS": {"steps": [{"tap": "A", "wait": 5}]}},
            {"CROSS": {"steps": [{"wait": 0}]}},
            {"CROSS": {"steps": [{"down": "NOPE"}]}},
            {"CROSS": {"steps": [{"up": "A", "hold": 5}]}},
            {"CROSS": {"steps": [{"x": 1}]}},
            {"CROSS": {"mode": "hold", "steps": [{"down": "A"}, {"up": "A"}]}},   # would spin
            {"CROSS": {"steps": [{"wait": 1}] * 65}},
            [],
        ]
        for b in bad:
            with self.assertRaises(ProfileError, msg=str(b)):
                normalize_profile({"macros": b})
