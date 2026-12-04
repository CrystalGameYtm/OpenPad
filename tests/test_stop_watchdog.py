import threading
import unittest

from gamepad_remapd import daemon


class StopWatchdog(unittest.TestCase):
    def test_fires_when_shutdown_hangs(self):
        done = threading.Event()
        codes = []
        daemon._arm_stop_watchdog(0.05, lambda c: (codes.append(c), done.set()))
        self.assertTrue(done.wait(2))
        self.assertEqual(codes, [0])

    def test_cancelled_when_shutdown_finishes(self):
        fired = []
        t = daemon._arm_stop_watchdog(0.2, lambda c: fired.append(c))
        t.cancel()
        t.join(1)
        self.assertEqual(fired, [])
