"""Test web page: checks the gamepad layout in the browser.

    python tools/testpage.py                 
    python tools/testpage.py /dev/hidraw10   

Needs neither the daemon, nor /dev/uinput, nor aiohttp (standard library only):
it reads raw hidraw reports the same way as `monitor`, and shows in real time which buttons are
recognized, where they map to, the position of the sticks and triggers, plus the raw report
byte by byte — with the changed bytes highlighted (this is how hidden buttons, absent
from the layout, are found). It emulates and changes nothing; several processes may read hidraw.

Security: listens on loopback only, checks Host/Origin (protection against DNS rebinding and
foreign pages in the browser).
"""
from __future__ import annotations

import json
import sys
import logging
import threading
import time
import webbrowser
from collections import deque
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, Deque, Dict, List, Optional
from urllib.parse import urlsplit

import gamepad_remapd
from gamepad_remapd.input import DeviceGone, drop_shadowed_evdev, enumerate_devices, open_device, run_handshake
from gamepad_remapd.logic.layout import HAT_DEFAULT_TARGETS, DeviceLayout, ReportParser
from gamepad_remapd.logic.handshake_lib import BUILTIN_LIBRARY, load_library
from gamepad_remapd.logic.hid_descriptor import DescriptorError, parse_report_descriptor
from gamepad_remapd.tools import calibrate_job as calj
from tools import handshake_probe as hsp
from gamepad_remapd.config import ConfigError, DaemonConfig, load_config
from gamepad_remapd.web.locales import list_locales, load_locale
from gamepad_remapd.logic.autolayout import find_layout as _find_layout
from gamepad_remapd.i18n import tr
from tools import _common as common

log = logging.getLogger(__name__)



def _ui_config() -> DaemonConfig:
    """daemon.json for the language setting only; a broken file must not break the test page."""
    try:
        return load_config()
    except ConfigError:
        return DaemonConfig()


HERE = Path(__file__).resolve().parent / "testpage_web"           # the page of this tool
SHARED = Path(gamepad_remapd.__file__).resolve().parent / "web" / "static"     # i18n.js is shared with the Web UI
PAGE_FILES = {"/": (HERE / "testpage.html", "text/html; charset=utf-8"),
              "/testpage.js": (HERE / "testpage.js", "text/javascript; charset=utf-8"),
              "/i18n.js": (SHARED / "i18n.js", "text/javascript; charset=utf-8"),
              "/testpage.css": (HERE / "testpage.css", "text/css; charset=utf-8")}
CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
       "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
AUTO_PERIOD_S = 1.0             
SILENT_S = 6.0                  
ERROR_RETRY_S = 5.0             
MIN_FRAME_S = 1 / 60            # SSE frames no more often than 60 Hz; button press events are not lost meanwhile
EVENT_BACKLOG = 512


# ===========================================================================

# ===========================================================================
class Probe:
    """An open device + a read thread. The only place changed by two threads —
        `snap` (replaced as a whole object) and `events` (a deque with a monotonic counter).
    """

    def __init__(self, info, layout: DeviceLayout, open_fn: Callable):
        self.info, self.layout = info, layout
        self.pr = ReportParser(layout)
        self._open_fn = open_fn
        self.cond = threading.Condition()
        self.seq = 0
        self.snap: dict = {"raw": "", "buttons": [], "axes": {}, "n": 0, "hz": 0, "len": 0}
        self.events: Deque[dict] = deque(maxlen=EVENT_BACKLOG)
        self.ev_count = 0
        self.status = {"state": "starting", "message": ""}
        self.stop = threading.Event()
        self.started = time.monotonic()
        self.dev = None
        self.thread = threading.Thread(target=self._run, name="testpage-reader", daemon=True)

    def start(self) -> None:
        self.thread.start()

    def close(self) -> None:
        self.stop.set()
        dev = self.dev
        if dev is not None:
            try:
                dev.wake()
            except Exception:  # noqa: BLE001
                pass
        self.thread.join(timeout=2)

    def _set_status(self, state: str, message: str = "") -> None:
        with self.cond:
            self.status = {"state": state, "message": message}
            self.seq += 1
            self.cond.notify_all()

    def _run(self) -> None:
        pr, lay = self.pr, self.layout
        try:
            self.dev = self._open_fn(self.info, lay.read_size)
        except PermissionError as e:
            self._set_status("error", tr('no permission for {0}: {1}. Check udev/ACL.', self.info.path, e))
            return
        except Exception as e:  # noqa: BLE001
            self._set_status("error", tr('could not open {0}: {1}', self.info.path, e))
            return
        dev = self.dev
        try:
            if lay.handshake:
                run_handshake(dev, lay.handshake)
            self._set_status("running")
            prev_word: Optional[int] = None
            n, tick, tick_n = 0, time.monotonic(), 0
            while not self.stop.is_set():
                raw = dev.read()
                if raw is None:
                    continue
                if len(raw) < pr.min_len or (pr.rid is not None and raw[0] != pr.rid) \
                        or (pr.sync is not None and raw[pr.sync[0]] != pr.sync[1]):
                    continue                                   
                word, vals = pr.parse(raw)
                n += 1
                tick_n += 1
                now = time.monotonic()
                hz = self.snap["hz"]
                if now - tick >= 1.0:
                    hz, tick, tick_n = round(tick_n / (now - tick)), now, 0
                if prev_word is not None:
                    changed = word ^ prev_word
                    while changed:
                        low = changed & -changed
                        bit = low.bit_length() - 1
                        changed ^= low
                        name = pr.src_names[bit] if bit < len(pr.src_names) else None
                        if name is None:
                            continue
                        target = lay.buttons[name].target if name in lay.buttons \
                            else HAT_DEFAULT_TARGETS.get(name)
                        self.ev_count += 1
                        self.events.append({"id": self.ev_count, "t": round(time.time(), 3),
                                            "name": name, "target": target,
                                            "down": bool(word >> bit & 1)})
                prev_word = word
                pressed = [nm for i, nm in enumerate(pr.src_names) if nm and word >> i & 1]
                axes = {nm: vals[i] for nm, i in pr.index.items()}
                with self.cond:
                    self.snap = {"raw": raw.hex(), "buttons": pressed, "axes": axes,
                                 "n": n, "hz": hz, "len": len(raw)}
                    self.seq += 1
                    self.cond.notify_all()
        except DeviceGone:
            self._set_status("gone", tr('device disconnected'))
        except Exception as e:  # noqa: BLE001
            log.exception(tr('read error'))
            self._set_status("error", str(e))
        finally:
            try:
                dev.close()
            except Exception:  # noqa: BLE001
                pass

    # ---- layout description for the UI ----
    def describe(self) -> dict:
        lay, pr = self.layout, self.pr
        names = [nm for nm in pr.src_names if nm]
        covered = sorted({b.byte for b in lay.buttons.values()}
                         | {f.offset + k for f in lay.fields.values()
                            for k in range(_width(f))}
                         | ({lay.hat.byte} if lay.hat else set())
                         | ({0} if lay.report_id is not None else set())
                         | ({lay.sync[0]} if lay.sync else set()))
        return {
            "device": self.info.as_dict(), "layout": lay.id, "layout_name": lay.name,
            "generated": lay.generated, "notes": lay.notes,
            "buttons": [{"name": nm,
                         "target": (lay.buttons[nm].target if nm in lay.buttons
                                    else HAT_DEFAULT_TARGETS.get(nm))} for nm in names],
            "fields": {nm: {"min": f.raw_min, "max": f.raw_max, "center": f.center}
                       for nm, f in lay.fields.items()},
            "sticks": {k: list(v) for k, v in lay.sticks.items()},
            "triggers": dict(lay.triggers),
            "covered_bytes": covered,
        }


def _width(f) -> int:
    from gamepad_remapd.logic.layout import _NUMERIC_FMT
    return _NUMERIC_FMT[f.fmt][0] if f.fmt is not None else (f.bit_offset + f.bits + 7) // 8


# ===========================================================================

# ===========================================================================
def _usage_str(info) -> str:
    """A short description of the HID-descriptor interface for choosing "where to send the handshake": 'FFA0:0001 ...'."""
    desc = getattr(info, "descriptor", None)
    if not desc:
        return ""
    try:
        apps = parse_report_descriptor(desc).applications
    except DescriptorError:
        return ""
    return " ".join(f"{p:04X}:{u:04X}" for p, u in apps[:3])


class TestPage:
    """Page state: the current Probe + auto-detection (the thread watches the devices)."""

    def __init__(self, layouts: Dict[str, DeviceLayout], backend: str = "auto", *,
                 enumerate_fn: Callable = enumerate_devices, open_fn: Callable = open_device,
                 auto: bool = True, library=None, save_dir: Optional[Path] = None,
                 probe_kwargs: Optional[dict] = None):
        self.layouts, self.backend = layouts, backend
        self.library = library if library is not None else load_library(BUILTIN_LIBRARY)
        self.save_dir = save_dir
        self.probe_kwargs = dict(probe_kwargs or {})            
        self._job: Optional[hsp.HandshakeProbe] = None
        self._job_thread: Optional[threading.Thread] = None
        self._job_events: List[dict] = []
        self._job_info = None
        self._calib: Optional[calj.CalibJob] = None
        self.calib_kwargs: dict = {}                            # baseline_s etc. (for tests)
        self.enumerate_fn, self.open_fn = enumerate_fn, open_fn
        self.lock = threading.RLock()
        self.probe: Optional[Probe] = None
        self.gen = 0                      
        self.auto = auto
        self._rejected: set = set()       
        self._settled = False             
        self._last_paths: set = set()
        self._retry_at = 0.0
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    # ---- listing and ranking ----
    def _layout_of(self, info) -> Optional[DeviceLayout]:
        try:
            return _find_layout(info, self.layouts)
        except Exception:  # noqa: BLE001
            return None

    def _scan(self):
        """-> (visible, candidates): visible — for the list in the UI (without evdev duplicates), candidates —
                [(info, layout)] by quality: 0 ready layout, 1 auto (hidraw/evdev), 3 "shadowed" evdev.
        """
        infos = list(self.enumerate_fn(self.backend))
        lay = {i.path: self._layout_of(i) for i in infos}
        visible = drop_shadowed_evdev(infos, lambda i: lay[i.path] is not None)
        vis = {i.path for i in visible}

        def rank(i) -> int:
            if i.path not in vis:
                return 3
            return 0 if lay[i.path] and not lay[i.path].generated else 1
        cands = sorted(((rank(i), n, i) for n, i in enumerate(infos) if lay[i.path]), key=lambda t: t[:2])
        return visible, lay, [(i, lay[i.path]) for _, _, i in cands]

    def devices(self) -> List[dict]:
        visible, lay, _ = self._scan()
        out = []
        for i in visible:
            d = i.as_dict()
            d["usage"] = _usage_str(i)
            d["layout"] = lay[i.path].id if lay[i.path] else None
            d["generated"] = bool(lay[i.path] and lay[i.path].generated)
            out.append(d)
        return out

    # ---- handshake search ----
    def start_probe(self, path: str, broad: bool) -> dict:
        info = next((i for i in self.enumerate_fn(self.backend) if i.path == path), None)
        if info is None:
            raise LookupError(tr('device {0} not found', path))
        if info.backend in ("evdev", "xusb"):
            raise ValueError(tr('evdev devices need no handshake'))
        with self.lock:
            if self._job_thread is not None and self._job_thread.is_alive():
                raise ValueError(tr('a search is already running'))
            self._close_locked()                           
            self._job_events = []
            self._job_info = info
            job = hsp.HandshakeProbe(info, self.library, layouts=self.layouts, broad=broad,
                                     open_fn=self.open_fn, emit=self._job_emit, **self.probe_kwargs)
            self._job = job
            self._job_thread = threading.Thread(target=job.run, name="handshake-probe", daemon=True)
            self._job_thread.start()
        return self.probe_status()

    def _job_emit(self, ev: dict) -> None:
        self._job_events.append(ev)
        del self._job_events[:-200]

    def probe_status(self) -> dict:
        job, th = self._job, self._job_thread
        running = bool(th and th.is_alive())
        res = job.result.to_dict() if job and job.result and not running else None
        return {"running": running, "path": self._job_info.path if self._job_info else None,
                "events": list(self._job_events), "result": res}

    def stop_probe(self) -> None:
        if self._job is not None:
            self._job.stop()

    def save_probe(self) -> dict:
        job = self._job
        if job is None or job.result is None or self._job_info is None:
            raise ValueError(tr('no search result'))
        if self.save_dir is None:
            raise ValueError(tr('the save directory is not set'))
        dest = hsp.save_learned(job.result, self._job_info, self.layouts, self.save_dir, self.library)
        lay = DeviceLayout.from_file(dest)
        with self.lock:
            self.layouts[lay.id] = lay                      
            self._rejected.clear()
            self._settled = False
            self.auto = True
        return {"saved": str(dest), "layout": lay.id}

    # ---- calibration wizard ----
    def start_calib(self, path: str, broad: bool) -> dict:
        info = next((i for i in self.enumerate_fn(self.backend) if i.path == path), None)
        if info is None:
            raise LookupError(tr('device {0} not found', path))
        with self.lock:
            if self._calib is not None and self._calib.active:
                raise ValueError(tr('the wizard is already running'))
            if self._job_thread is not None and self._job_thread.is_alive():
                raise ValueError(tr('a handshake search is in progress'))
            job = calj.CalibJob(info, self.layouts, self.library, open_fn=self.open_fn, broad=broad,
                                **self.calib_kwargs)
            self._close_locked()                           
            self._calib = job
            job.start()
        return self.calib_status()

    def calib_status(self) -> dict:
        job = self._calib
        return {"active": False, "state": "idle"} if job is None else {"active": job.active, **job.status()}

    def calib_action(self, action: str) -> dict:
        job = self._calib
        if job is None or not job.active:
            raise ValueError(tr('the wizard is not running'))
        if action == "skip":
            job.skip()
        elif action == "done":
            job.finish_step()
        elif action == "stop":
            job.stop()
            job.join(2)
        else:
            raise ValueError(tr('unknown action {0!r}', action))
        return self.calib_status()

    def save_calib(self) -> dict:
        job = self._calib
        if job is None:
            raise ValueError(tr('no wizard result'))
        if self.save_dir is None:
            raise ValueError(tr('the save directory is not set'))
        dest = job.save(self.save_dir)
        lay = DeviceLayout.from_file(dest)
        with self.lock:
            self.layouts[lay.id] = lay                      
            self._rejected.clear()
            self._settled = False
            self.auto = True
        return {"saved": str(dest), "layout": lay.id}

    # ---- open/close ----
    def _close_locked(self) -> None:
        if self.probe:
            self.probe.close()
            self.probe = None
            self.gen += 1

    def _open_locked(self, info, lay: DeviceLayout) -> dict:
        self._close_locked()
        self.probe = Probe(info, lay, self.open_fn)
        self.gen += 1
        self.probe.start()
        return {"gen": self.gen, **self.probe.describe()}

    def open(self, path: str, layout_id: Optional[str]) -> dict:
        """Manual open (from the UI/CLI): turns auto-detection off so that it does not override the choice."""
        info = next((i for i in self.enumerate_fn(self.backend) if i.path == path), None)
        if info is None:
            raise LookupError(tr('device {0} not found', path))
        lay = self.layouts.get(layout_id) if layout_id else _find_layout(info, self.layouts)
        if lay is None:
            raise ValueError(tr('there is no layout for this interface (and it does not look like a gamepad); try another node of the same device'))
        with self.lock:
            self.auto = False
            return self._open_locked(info, lay)

    def current(self) -> dict:
        with self.lock:
            return {"gen": self.gen, **self.probe.describe()} if self.probe else {}

    def close(self) -> None:
        with self.lock:
            self.auto = False
            self._close_locked()

    def set_auto(self, on: bool) -> None:
        with self.lock:
            self.auto = bool(on)
            self._rejected.clear()
            self._settled = False
            self._retry_at = 0.0

    def layout_ids(self) -> List[dict]:
        return [{"id": l.id, "name": l.name, "generated": l.generated}
                for l in sorted(self.layouts.values(), key=lambda l: l.id)]

    # ---- auto-detection ----
    def auto_tick(self, now: Optional[float] = None) -> None:
        """One step: find the gamepad, open the best node, switch to another one if this one is silent,
        reconnect after hotplug. Called by the thread once every AUTO_PERIOD_S (and from tests).
        """
        now = time.monotonic() if now is None else now
        visible, lay, cands = self._scan()
        paths = {i.path for i, _ in cands}
        with self.lock:
            if paths != self._last_paths:                   
                self._rejected.clear()
                self._settled = False
                self._last_paths = paths
            if not self.auto or (self._job_thread is not None and self._job_thread.is_alive()) \
                    or (self._calib is not None and self._calib.active):
                return
            p = self.probe
            if p is not None:
                st = p.status["state"]
                if p.info.path not in paths and st != "starting":
                    self._close_locked()                    
                elif st == "error":
                    if self._retry_at == 0.0:
                        self._retry_at = now + ERROR_RETRY_S    
                    elif now >= self._retry_at:
                        self._rejected.add(p.info.path)
                        self._retry_at = 0.0
                        self._close_locked()
                elif st == "gone":
                    self._close_locked()
                elif st == "running" and p.snap["n"] == 0 and not self._settled \
                        and time.monotonic() - p.started > SILENT_S and len(cands) > 1:
                    self._rejected.add(p.info.path)         
                    self._close_locked()
                p = self.probe
            if p is None:
                pick = next(((i, l) for i, l in cands if i.path not in self._rejected), None)
                if pick is None and cands:                  
                    self._rejected.clear()
                    self._settled = True
                    pick = cands[0]
                if pick:
                    log.info(tr('auto-detect: opening %s (%s)'), pick[0].path, pick[1].id)
                    self._open_locked(*pick)

    def start_auto(self) -> None:
        def loop() -> None:
            while not self._stop.is_set():
                try:
                    self.auto_tick()
                except Exception:  # noqa: BLE001
                    log.exception(tr('auto-detect'))
                self._stop.wait(AUTO_PERIOD_S)
        self._thread = threading.Thread(target=loop, name="testpage-auto", daemon=True)
        self._thread.start()

    def shutdown(self) -> None:
        self._stop.set()
        self.stop_probe()
        if self._calib is not None:
            self._calib.stop()
            self._calib.join(2)
        if self._job_thread is not None:
            self._job_thread.join(timeout=3)
        self.close()


def _make_handler(tp: TestPage, allowed_hosts: set):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "gamepad-testpage"

        def log_message(self, *a) -> None:      
            pass

        # ---- helpers ----
        def _guard(self) -> bool:
            host = (self.headers.get("Host") or "").lower()
            origin = self.headers.get("Origin")
            if host not in allowed_hosts or (origin and urlsplit(origin).netloc.lower() not in allowed_hosts):
                self._json({"error": "forbidden origin/host"}, HTTPStatus.FORBIDDEN)
                return False
            return True

        def _headers(self, ctype: str, length: Optional[int], status=HTTPStatus.OK) -> None:
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            if length is not None:
                self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", CSP)

        def _json(self, obj, status=HTTPStatus.OK) -> None:
            body = json.dumps(obj, ensure_ascii=False).encode()
            self._headers("application/json; charset=utf-8", len(body), status)
            self.end_headers()
            self.wfile.write(body)

        # ---- GET ----
        def do_GET(self) -> None:  # noqa: N802
            if not self._guard():
                return
            path = urlsplit(self.path).path
            if path in PAGE_FILES:
                fname, ctype = PAGE_FILES[path]
                try:
                    body = fname.read_bytes()
                except OSError:
                    return self._json({"error": tr('page file not found')}, HTTPStatus.NOT_FOUND)
                self._headers(ctype, len(body))
                self.end_headers()
                self.wfile.write(body)
            elif path == "/api/locales":
                cfg = _ui_config()
                self._json({"configured": cfg.language, "available": list_locales(cfg.locales_dir)})
            elif path.startswith("/api/locale/"):
                loc = load_locale(path[len("/api/locale/"):], _ui_config().locales_dir)
                if loc is None:
                    return self._json({"error": "unknown locale"}, HTTPStatus.NOT_FOUND)
                self._json(loc)
            elif path == "/api/devices":
                self._json({"devices": tp.devices(), "layouts": tp.layout_ids(), "auto": tp.auto,
                            "active": tp.probe.info.path if tp.probe else None})
            elif path == "/api/probe":
                self._json(tp.probe_status())
            elif path == "/api/calib":
                self._json(tp.calib_status())
            elif path == "/api/current":
                self._json(tp.current())
            elif path == "/api/events":
                self._sse()
            else:
                self._json({"error": tr('not found')}, HTTPStatus.NOT_FOUND)

        # ---- POST ----
        def do_POST(self) -> None:  # noqa: N802
            if not self._guard():
                return
            path = urlsplit(self.path).path
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(min(n, 65536)) or b"{}")
                if not isinstance(body, dict):
                    raise ValueError(tr('a JSON object is expected'))
            except (ValueError, json.JSONDecodeError) as e:
                return self._json({"error": tr('invalid body: {0}', e)}, HTTPStatus.BAD_REQUEST)
            try:
                if path == "/api/open":
                    self._json(tp.open(str(body.get("path", "")), body.get("layout") or None))
                elif path == "/api/close":
                    tp.close()
                    self._json({})
                elif path == "/api/probe":
                    self._json(tp.start_probe(str(body.get("path", "")), bool(body.get("broad", False))))
                elif path == "/api/probe/stop":
                    tp.stop_probe()
                    self._json({})
                elif path == "/api/probe/save":
                    self._json(tp.save_probe())
                elif path == "/api/calib":
                    self._json(tp.start_calib(str(body.get("path", "")), bool(body.get("broad", False))))
                elif path in ("/api/calib/skip", "/api/calib/done", "/api/calib/stop"):
                    self._json(tp.calib_action(path.rsplit("/", 1)[1]))
                elif path == "/api/calib/save":
                    self._json(tp.save_calib())
                elif path == "/api/auto":
                    tp.set_auto(bool(body.get("on", True)))
                    self._json({"auto": tp.auto})
                else:
                    self._json({"error": tr('not found')}, HTTPStatus.NOT_FOUND)
            except LookupError as e:
                self._json({"error": str(e)}, HTTPStatus.NOT_FOUND)
            except ValueError as e:
                self._json({"error": str(e)}, HTTPStatus.BAD_REQUEST)

        # ---- Server-Sent Events ----
        def _sse(self) -> None:
            self._headers("text/event-stream", None)
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            self.close_connection = True
            last_seq, last_ev, gen, last_sent = -1, 0, -1, 0.0
            try:
                while True:
                    probe = tp.probe
                    if probe is None or tp.gen != gen:
                        gen = tp.gen
                        last_seq, last_ev = -1, 0
                        if probe is None:
                            self._send("idle", {"gen": gen})
                            time.sleep(0.3)
                            continue
                    with probe.cond:
                        if probe.seq == last_seq:
                            probe.cond.wait(timeout=1.0)
                        seq, snap, status = probe.seq, probe.snap, probe.status
                    if seq == last_seq:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
                        continue
                    wait = MIN_FRAME_S - (time.monotonic() - last_sent)
                    if wait > 0:
                        time.sleep(wait)
                        with probe.cond:
                            seq, snap, status = probe.seq, probe.snap, probe.status
                    evs = [e for e in list(probe.events) if e["id"] > last_ev]
                    if evs:
                        last_ev = evs[-1]["id"]
                    last_seq, last_sent = seq, time.monotonic()
                    self._send("state", {"gen": gen, "status": status, "events": evs, **snap})
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass

        def _send(self, event: str, data: dict) -> None:
            self.wfile.write(f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n".encode())
            self.wfile.flush()

    return Handler


def make_server(tp: TestPage, host: str = "127.0.0.1", port: int = 8766) -> ThreadingHTTPServer:
    class Server(ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True

        def handle_error(self, request, client_address) -> None:
            import sys
            if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
                return                      
            super().handle_error(request, client_address)

    srv = Server((host, port), lambda *a, **k: None)      
    real = srv.server_address[1]
    allowed = {f"127.0.0.1:{real}", f"localhost:{real}", f"[::1]:{real}"}
    srv.RequestHandlerClass = _make_handler(tp, allowed)
    return srv


def run(path: Optional[str], layouts: Dict[str, DeviceLayout], layout_id: Optional[str] = None,
        backend: str = "auto", port: int = 8766, open_browser: bool = True, *,
        save_dir: Optional[Path] = None, library=None) -> int:
    tp = TestPage(layouts, backend, auto=not path, save_dir=save_dir, library=library)
    try:
        srv = make_server(tp, "127.0.0.1", port)
    except OSError as e:
        print(tr('could not bind port {0}: {1}  (another port: --port N)', port, e))
        return 1
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    if path:
        try:
            tp.open(path, layout_id)
        except (LookupError, ValueError) as e:
            print(f"{path}: {e}")
            srv.server_close()
            return 1
    if tp.auto:
        tp.start_auto()
    print(tr('Test page: {0}   (Ctrl-C to quit)', url)
          + (tr('\n'
                'Auto-detect is on: the gamepad will be found and opened automatically.') if tp.auto else ""))
    if open_browser:
        try:
            webbrowser.open(url)
        except Exception:  # noqa: BLE001
            pass
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        tp.shutdown()
        srv.server_close()
    return 0


def main(argv=None) -> int:
    def build():
        tp = common.parser(tr('a web page for checking buttons and axes in the browser (without the daemon)'))
        tp.add_argument("path", nargs="?", help=tr('/dev/hidrawN (can be chosen on the page)'))
        tp.add_argument("--layout", help=tr('layout id (default: by VID/PID, then auto)'))
        tp.add_argument("--port", type=int, default=8766)
        tp.add_argument("--no-browser", action="store_true", help=tr('do not open the browser automatically'))
        return tp
    args = common.start(argv, build)

    def go() -> int:
        cfg = common.config(args)
        layouts = common.layouts_for(cfg)
        if args.layout and args.layout not in layouts:
            print(tr('layout {0!r} not found (available: {1})', args.layout, ', '.join(sorted(layouts)) or '—'), file=sys.stderr)
            return 1
        library = common.handshake_library(cfg)
        if library is None:
            return 1
        return run(args.path, layouts, args.layout, cfg.backend, args.port, not args.no_browser,
                   save_dir=cfg.devices_dir, library=library)
    return common.guarded(go)


if __name__ == "__main__":
    sys.exit(main())
