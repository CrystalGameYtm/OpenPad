import os
import tempfile
import unittest
from pathlib import Path

from gamepad_remapd import daemon
from gamepad_remapd.config import DaemonConfig


@unittest.skipUnless(os.name == "posix", "flock")
class SingleInstance(unittest.TestCase):
    def test_second_instance_is_refused_and_lock_is_released_with_the_first(self):
        with tempfile.TemporaryDirectory() as d:
            cfg = DaemonConfig(control_endpoint=f"unix:{Path(d) / 'run' / 'control.sock'}")
            lock = Path(d) / "x.lock"
            daemon._LOCK_FH = None
            first = daemon.acquire_single_instance(cfg, lock)
            self.assertIsNotNone(first)
            self.assertEqual(lock.read_text(), str(os.getpid()))
            held, daemon._LOCK_FH = daemon._LOCK_FH, None          # the same process asks again, as a second daemon would
            with self.assertRaises(daemon.AlreadyRunning) as cm:
                daemon.acquire_single_instance(cfg, lock)
            self.assertIn(str(os.getpid()), str(cm.exception))
            held.close()                                          # the first one exits: the kernel releases the lock
            daemon._LOCK_FH = None
            self.assertIsNotNone(daemon.acquire_single_instance(cfg, lock))
            daemon._LOCK_FH.close()
            daemon._LOCK_FH = None

    def test_tcp_endpoint_has_no_lock(self):
        daemon._LOCK_FH = None
        self.assertIsNone(daemon.acquire_single_instance(DaemonConfig(control_endpoint="tcp:127.0.0.1:8764")))
