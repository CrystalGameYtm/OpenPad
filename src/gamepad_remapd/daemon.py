"""Daemon entry point: initializes the components and runs the asyncio loop.

Startup order (important):
  1. tune_interpreter()   — GC/GIL settings BEFORE the reader threads are created;
  2. load layouts         — an error in one user file is not fatal;
  3. control server       — so the Web UI can connect right away;
  4. device manager       — the first scan opens the gamepads it finds.
"""
from __future__ import annotations

import asyncio
import logging
import multiprocessing
import os
import signal
import tempfile
import threading
import time
from pathlib import Path
from typing import Dict, Optional

from .config import BUILTIN_PROFILES, DaemonConfig, read_or_create_token
from .core.manager import Manager
from .core.realtime import tune_interpreter
from .ipc.server import ControlServer
from .logic.layout import DeviceLayout, LayoutError
from .store import ProfileStore
from .i18n import tr

log = logging.getLogger(__name__)


def load_layouts_safe(dirs) -> Dict[str, DeviceLayout]:
    """Like logic.layout.load_layouts, but a broken file is only logged (the daemon does not
    crash because of an error in a user layout).
    """
    out: Dict[str, DeviceLayout] = {}
    for d in dirs:
        d = Path(d)
        if not d.is_dir():
            continue
        for p in sorted(d.glob("*.json")):
            if p.name.startswith("_"):
                continue                      
            try:
                lay = DeviceLayout.from_file(p)
            except (LayoutError, OSError) as e:
                log.error(tr('layout %s skipped: %s'), p, e)
                continue
            out[lay.id] = lay
    return out


async def amain(cfg: DaemonConfig, stop: Optional[asyncio.Event] = None) -> None:
    tune_interpreter(cfg.switch_interval_s)
    layouts = load_layouts_safe(cfg.layout_dirs())
    log.info(tr('layouts loaded: %s'), ", ".join(sorted(layouts)) or "—")
    store = ProfileStore(cfg.profiles_dir, BUILTIN_PROFILES, cfg.state_path)
    manager = Manager(cfg, store, layouts)

    endpoint = cfg.endpoint()
    token = read_or_create_token(cfg.token_path) if endpoint.startswith("tcp:") else None
    server = ControlServer(manager, store, endpoint, token)
    await server.start()
    await manager.start()

    stop = stop or asyncio.Event()
    manager.on_fatal = stop.set
    loop = asyncio.get_running_loop()
    if os.name == "posix":
        for sig in (signal.SIGINT, signal.SIGTERM):
            loop.add_signal_handler(sig, stop.set)   
    try:
        await stop.wait()
    finally:
        log.info(tr('stopping…'))
        watchdog = _arm_stop_watchdog()
        try:
            await manager.stop()                     # release_all + destroy the uinput devices
            await server.stop()
        finally:
            watchdog.cancel()
        if endpoint.startswith("unix:"):
            try:
                os.unlink(endpoint[5:])
            except OSError:
                pass


class AlreadyRunning(RuntimeError):
    pass


_LOCK_FH = None


def _lock_path() -> Path:
    """One lock per user, in /dev/shm: it survives a logout (unlike /run/user/<uid>, which logind wipes when the last session
    ends: a daemon that lives on as a system service then loses its socket AND its lock file, and a second daemon starts
    without noticing)."""
    shm = Path("/dev/shm")
    base = shm if shm.is_dir() and os.access(shm, os.W_OK) else Path(tempfile.gettempdir())
    return base / f"gamepad-remapd-{os.getuid()}.lock"


def acquire_single_instance(cfg: DaemonConfig, path: Optional[Path] = None):
    """Only ONE daemon per user. Two of them (say, the hiding systemd service and a `serve` started by hand) both detach the
    kernel driver and claim the same USB interface, which kicks the other one out ("Cannot send after transport endpoint
    shutdown", "usbfs: process ... did not claim interface 0 before use" in dmesg) every few seconds, forever. The lock is
    an flock: the kernel drops it when the process dies, so it can never be stale. Not used with a TCP endpoint (Windows)."""
    global _LOCK_FH
    if _LOCK_FH is not None or os.name != "posix" or not cfg.endpoint().startswith("unix:"):
        return None
    import fcntl
    path = path or _lock_path()
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)
    if os.fstat(fd).st_uid != os.geteuid():                 # somebody else's file in a shared directory: do not trust it
        os.close(fd)
        raise PermissionError(tr('{0} belongs to another user: refusing to use it', str(path)))
    fh = os.fdopen(fd, "r+")
    try:
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        fh.seek(0)
        pid = fh.read().strip()
        fh.close()
        raise AlreadyRunning(tr('another gamepad-remapd is already running (pid {0}). Stop it first: '
                                'sudo systemctl stop gamepad-remapd; systemctl --user stop gamepad-remapd; or close the other terminal',
                                pid or "?")) from None
    fh.seek(0)
    fh.truncate()
    fh.write(str(os.getpid()))
    fh.flush()
    _LOCK_FH = fh
    return fh


STOP_TIMEOUT_S = 8.0


def _arm_stop_watchdog(seconds: float = STOP_TIMEOUT_S, exit_fn=os._exit) -> threading.Timer:
    """If the shutdown hangs (a USB/uinput call that never returns) the process ends anyway after `seconds`: a stuck
    "stopping…" must not block a restart, the handover to the hiding service or a reboot (systemd would wait its whole timeout).
    The kernel closes our descriptors: virtual devices vanish. Exit code 0: a user service with Restart=on-failure must not
    come back by itself and fight the service that takes over."""
    def fire() -> None:
        log.error(tr('shutdown did not finish in %.0f s: exiting anyway'), seconds)
        exit_fn(0)
    t = threading.Timer(seconds, fire)
    t.daemon = True
    t.start()
    return t


def run_daemon(cfg: DaemonConfig) -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s daemon %(levelname)s %(message)s")
    import faulthandler
    faulthandler.enable()                           # a crash in native code (libusb, hidapi) leaves the stacks of all threads in the log
    acquire_single_instance(cfg)                    # raises AlreadyRunning (cli prints it) before anything touches the devices
    try:
        asyncio.run(amain(cfg))
    except KeyboardInterrupt:
        pass


def _watch_parent(is_alive, on_dead, interval: float = 1.0, sleep=time.sleep) -> None:
    """Blocks until `is_alive()` is false, then calls `on_dead()` (the Web process must not outlive the daemon)."""
    while is_alive():
        sleep(interval)
    on_dead()


def _web_entry(cfg: DaemonConfig) -> None:
    """Entry point of the Web child: exits when the daemon is killed (otherwise an orphan keeps the port busy)."""
    parent = multiprocessing.parent_process()
    if parent is not None:
        threading.Thread(target=_watch_parent, args=(parent.is_alive, lambda: os._exit(0)),
                         name="parent-watch", daemon=True).start()
    from .web.app import run_web
    run_web(cfg)


def run_all(cfg: DaemonConfig) -> None:
    """The daemon in this process + the Web UI in a SEPARATE process (multiprocessing, spawn mode).

    spawn (not fork): the child does not inherit the daemon's threads/descriptors and
    works the same on Windows. A crash of the Web process does not affect the daemon.
    """
    acquire_single_instance(cfg)                    # before the Web process: otherwise a second instance fights for the port too
    proc = None
    if cfg.web_enabled:
        try:
            from .web.app import run_web
        except ImportError as e:        # aiohttp not installed: the daemon must work without the UI
            log.warning(tr("Web UI disabled: aiohttp is required (pip install 'gamepad-remapd[web]'): %s"), e)
        else:
            ctx = multiprocessing.get_context("spawn")
            proc = ctx.Process(target=_web_entry, args=(cfg,), name="gamepad-remapd-web", daemon=True)
            proc.start()
    try:
        run_daemon(cfg)
    finally:
        if proc is not None and proc.is_alive():
            proc.terminate()
            proc.join(3)
