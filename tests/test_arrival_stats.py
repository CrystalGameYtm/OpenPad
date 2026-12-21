"""Report arrival statistics: rate and pauses between incoming reports."""
import asyncio
import tempfile
import unittest

from .fakes import ds4_report, drain
from .test_integration import Rig


class Arrival(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._td = tempfile.TemporaryDirectory()
        self.rig = Rig(self._td.name)
        await self.rig.start()
        self.dev = await self.rig.plug()

    async def asyncTearDown(self):
        await self.rig.stop()
        self._td.cleanup()

    async def stats(self):
        return await self.rig.client.call("stats", device="hidraw7")

    async def test_rate_and_long_pause_are_counted(self):
        await self.rig.client.call("stats_reset", device="hidraw7")
        for i in range(60):
            self.dev.inject(ds4_report(cross=bool(i % 2)))
            await asyncio.sleep(0.02)
        await asyncio.sleep(0.06)                     # one pause of 60+ ms on top of the normal interval
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.3)
        drain(self.rig.r)
        st = await self.stats()
        self.assertGreaterEqual(st["gaps50"], 1, st)
        self.assertGreaterEqual(st["gap_max_ms"], 60, st)
        self.assertTrue(30 <= st["rate_hz"] <= 80, st)    # about 50 reports/s while it streamed

    async def test_reset_clears_arrival(self):
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.15)
        self.dev.inject(ds4_report(cross=False))
        await asyncio.sleep(0.05)
        await self.rig.client.call("stats_reset", device="hidraw7")
        self.dev.inject(ds4_report(cross=True))
        await asyncio.sleep(0.05)
        st = await self.stats()
        self.assertEqual(st["gaps100"], 0, st)
        self.assertLess(st["gap_max_ms"], 100, st)
