import asyncio
import tempfile
import time
import unittest
from pathlib import Path

from gamepad_remapd.ipc.server import ControlServer


class _M:  # the server only stores it
    cfg = None


class StopWithOpenClient(unittest.TestCase):
    def test_stop_does_not_wait_for_a_connected_client(self):
        async def run():
            with tempfile.TemporaryDirectory() as d:
                ep = f"unix:{Path(d) / 'c.sock'}"
                srv = ControlServer(_M(), None, ep, None)
                await srv.start()
                r, w = await asyncio.open_unix_connection(str(Path(d) / "c.sock"))   # a client that never disconnects
                await asyncio.sleep(0.1)
                t = time.monotonic()
                await srv.stop()
                dt = time.monotonic() - t
                w.close()
                return dt
        self.assertLess(asyncio.run(run()), 2.5)


if __name__ == "__main__":
    unittest.main()
