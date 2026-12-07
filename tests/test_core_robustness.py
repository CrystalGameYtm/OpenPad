import asyncio
import unittest

from gamepad_remapd.core.manager import Manager
from gamepad_remapd.core.session import Session


class Closable:
    def __init__(self):
        self.closed = False

    def close(self):
        self.closed = True


class BadHider:
    def release(self):
        raise PermissionError("chmod failed")


class Teardown(unittest.TestCase):
    def test_failing_hider_does_not_keep_the_device_open(self):
        s = object.__new__(Session)
        s.id, s.pipeline, s.out, s.dev, s._hider = "x", None, Closable(), Closable(), BadHider()
        dev, out = s.dev, s.out
        s._teardown()
        self.assertTrue(dev.closed)          # the USB interface is released: xpad can come back
        self.assertTrue(out.closed)
        self.assertIsNone(s._hider)


class CoreTask(unittest.TestCase):
    def test_dead_core_task_triggers_fatal(self):
        async def run():
            m = object.__new__(Manager)
            m._stopping = False
            fired = []
            m.on_fatal = lambda: fired.append(1)

            async def boom():
                raise RuntimeError("x")
            t = asyncio.create_task(boom(), name="scan")
            await asyncio.sleep(0)
            await asyncio.sleep(0)
            m._core_task_done(t)
            return fired
        self.assertEqual(asyncio.run(run()), [1])

    def test_cancelled_task_is_not_fatal(self):
        async def run():
            m = object.__new__(Manager)
            m._stopping = False
            fired = []
            m.on_fatal = lambda: fired.append(1)
            t = asyncio.create_task(asyncio.sleep(10))
            await asyncio.sleep(0)
            t.cancel()
            try:
                await t
            except asyncio.CancelledError:
                pass
            m._core_task_done(t)
            return fired
        self.assertEqual(asyncio.run(run()), [])
