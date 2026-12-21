"""HOT PATH: raw HID report -> parsing -> mapping -> virtual gamepad.

A single call to `Pipeline.process(raw)` runs the whole chain synchronously in the
reader thread. No asyncio transitions, queues, cross-thread copies or large
allocations: the software processing latency is the time of the call itself
(measured with a built-in histogram, see `stats()`).

Button mapping works on bit masks with an XOR diff:
    changed = src ^ src_prev
Only the bits that changed are processed (usually 0–2 per report), so the cost does not
depend on the number of buttons. Each target keeps a reference counter: if two physical
buttons map to one virtual button, it is released only when both are released. The number
of simultaneously held buttons is unlimited (no 6KRO/NKRO arrays — just a bit mask of any length).
"""
from __future__ import annotations

import threading
from math import sqrt  # noqa: F401  (kept for profilers; sqrt is used by StickProc)
from time import perf_counter_ns
from typing import List, Optional

from ..output.base import OutputBackend
from .curves import LUT_N  # noqa: F401
from .profile import CompiledProfile

HYST = 8  
HIST_BUCKETS = 2048  # 1 µs per bucket; anything longer than 2 ms goes into the last one


class Pipeline:
    __slots__ = ("out", "cp", "_seen", "ref", "src_prev", "last", "full_l", "full_r", "st_l", "st_r",
                 "count", "hist", "max_ns", "total_ns", "sniffer", "last_raw", "dropped",
                 "lock", "turbo_on", "macro_on", "wake",
                 "last_in", "gap_max_ns", "gaps20", "gaps50", "gaps100", "win_t0", "win_n", "win_gap",
                 "rate_hz", "rate_gap_ns")

    def __init__(self, out: OutputBackend):
        self.out = out
        self.cp: Optional[CompiledProfile] = None   
        self._seen: Optional[CompiledProfile] = None
        self.ref: List[int] = []                    
        self.src_prev = 0                           
        self.last = [0, 0, 0, 0, 0, 0]              
        self.st_l = [False, False]                  
        self.st_r = [False, False]
        self.full_l = self.full_r = 0               # is the "digital" LT/RT held?
        self.count = 0
        self._reset_arrival()
        self.hist = [0] * HIST_BUCKETS
        self.max_ns = 0
        self.total_ns = 0
        self.sniffer = None                         # HexSniffer | None
        self.last_raw = b""
        self.dropped = 0
        self.lock = threading.Lock()                # reader thread (process) vs turbo ticker (tick)
        self.turbo_on: dict = {}                    # source bit -> [next toggle (ns), pressed?]
        self.macro_on: dict = {}                    # source bit -> [step index, next time (ns), [held target id tuples]]
        self.wake: Optional[threading.Event] = None  # set when a turbo starts: the ticker re-plans

    # ---- control (called from the reader thread) ----
    def _rebind(self, cp: CompiledProfile) -> None:
        """Switch to a new profile: resets the state and re-applies the held buttons,
        so the new map takes effect without a release/press.
        """
        self.out.release_all()
        self.ref = [0] * (cp.n_targets or cp.n_buttons + 2)
        self.src_prev = 0       
        self.last = [0, 0, 0, 0, 0, 0]
        self.full_l = self.full_r = 0
        self.st_l = [False, False]
        self.st_r = [False, False]
        self.turbo_on.clear()
        self.macro_on.clear()
        self._seen = cp

    def reset_stats(self) -> None:
        self.count = 0
        self.hist = [0] * HIST_BUCKETS
        self.max_ns = 0
        self.total_ns = 0
        self.dropped = 0
        self._reset_arrival()

    def _reset_arrival(self) -> None:
        """Report ARRIVAL statistics (how often and how evenly reports come in), separate from processing time."""
        self.last_in = 0
        self.gap_max_ns = 0
        self.gaps20 = self.gaps50 = self.gaps100 = 0
        self.win_t0 = self.win_n = self.win_gap = 0
        self.rate_hz = 0.0
        self.rate_gap_ns = 0

    def stats(self) -> dict:
        """Processing-time statistics of one report (µs), from a 1 µs histogram."""
        n = self.count
        if not n:
            return {"count": 0, "dropped": self.dropped}
        arrival = {"rate_hz": round(self.rate_hz), "gap_ms": round(self.rate_gap_ns / 1e6, 1),
                   "gap_max_ms": round(self.gap_max_ns / 1e6, 1),
                   "gaps20": self.gaps20, "gaps50": self.gaps50, "gaps100": self.gaps100}

        def pct(p: float) -> int:
            target, acc = n * p, 0
            for i, c in enumerate(self.hist):
                acc += c
                if acc >= target:
                    return i
            return HIST_BUCKETS - 1
        return {"count": n, "dropped": self.dropped,
                "mean_us": round(self.total_ns / n / 1000, 2),
                "p50_us": pct(0.50), "p99_us": pct(0.99), "p999_us": pct(0.999),
                "max_us": round(self.max_ns / 1000, 1), **arrival}

    def _hold(self, targets, down: bool) -> None:
        """Press/release targets using reference counters (buttons, LT/RT, keys)."""
        ref, out, cp = self.ref, self.out, self.cp
        nb = cp.n_buttons
        if down:
            for t in targets:
                r = ref[t]
                ref[t] = r + 1
                if r == 0:                          
                    if t < nb:
                        out.set_button(t, True)
                    elif t == nb:
                        self.full_l = cp.press_l or 1
                    elif t == nb + 1:
                        self.full_r = cp.press_r or 1
                    else:                           
                        out.set_key(cp.key_codes[t - nb - 2], True)
        else:
            for t in targets:
                r = ref[t] - 1
                ref[t] = r
                if r == 0:                          
                    if t < nb:
                        out.set_button(t, False)
                    elif t == nb:
                        self.full_l = 0
                    elif t == nb + 1:
                        self.full_r = 0
                    else:
                        out.set_key(cp.key_codes[t - nb - 2], False)

    def _stages(self, level: int, stages, on: list) -> None:
        """Trigger stages: a threshold with hysteresis; a state change presses/releases the targets."""
        for k, (thr, ids) in enumerate(stages):
            if on[k]:
                if level < thr - HYST:
                    on[k] = False
                    self._hold(ids, False)
            elif level >= thr:
                on[k] = True
                self._hold(ids, True)

    # ---- turbo (autofire) ----
    def tick(self, now_ns: int) -> Optional[int]:
        """Runs due autofire toggles and macro steps. Called by the session's ticker thread;
        returns the next deadline (ns, perf_counter_ns clock) or None if idle.
        """
        with self.lock:
            cp = self.cp
            if (not self.turbo_on and not self.macro_on) or cp is None or cp is not self._seen:
                return None
            changed = False
            nxt = None
            for bit, st in self.turbo_on.items():
                half = cp.turbo.get(bit)
                if half is None:
                    continue
                if now_ns >= st[0]:
                    st[1] = not st[1]
                    st[0] = max(st[0] + half, now_ns + half // 2)
                    self._hold(cp.bit_targets[bit], st[1])
                    changed = True
                if nxt is None or st[0] < nxt:
                    nxt = st[0]
            for bit in list(self.macro_on):
                st = self.macro_on[bit]
                mode, steps = cp.macros[bit]
                n = 0
                while now_ns >= st[1] and n < 64:
                    n += 1
                    op, ids, ns = steps[st[0]]
                    if op == 0:
                        self._hold(ids, True)
                        st[2].append(ids)
                        changed = True
                    elif op == 1:
                        if ids in st[2]:
                            st[2].remove(ids)
                            self._hold(ids, False)
                            changed = True
                    else:
                        st[1] = max(st[1], now_ns) + ns if ns else st[1]
                    st[0] += 1
                    if st[0] >= len(steps):
                        if mode == "once":
                            self._macro_stop(bit)
                            changed = True
                            st = None
                            break
                        st[0] = 0
                if st is None:
                    continue
                if n >= 64 and now_ns >= st[1]:
                    st[1] = now_ns + 1_000_000
                if nxt is None or st[1] < nxt:
                    nxt = st[1]
            if changed:
                self.out.flush()
            return nxt

    def _macro_stop(self, bit: int) -> None:
        st = self.macro_on.pop(bit, None)
        if st is not None:
            for ids in st[2]:
                self._hold(ids, False)

    def _macro_edge(self, bit: int, down: bool, now: int, mode: str) -> None:
        running = bit in self.macro_on
        if mode == "hold":
            if down and not running:
                self.macro_on[bit] = [0, now, []]
            elif not down and running:
                self._macro_stop(bit)
        elif down:
            if mode == "toggle" and running:
                self._macro_stop(bit)
            elif not running:
                self.macro_on[bit] = [0, now, []]
        w = self.wake
        if w is not None:
            w.set()

    def halt(self) -> None:
        """Stops all autofire (the device is gone / the session stops); pressed targets are
        released by the caller's release_all().
        """
        with self.lock:
            self.turbo_on.clear()
            self.macro_on.clear()

    def _turbo_edge(self, bit: int, targets, down: bool, now: int, half: int) -> None:
        if down:
            if bit in self.turbo_on:
                return
            self._hold(targets, True)
            self.turbo_on[bit] = [now + half, True]
            w = self.wake
            if w is not None:
                w.set()
        else:
            st = self.turbo_on.pop(bit, None)
            if st is not None and st[1]:
                self._hold(targets, False)

    # ---- HOT PATH ----
    def process(self, raw: bytes) -> None:
        # arrival timing is taken BEFORE the lock, so a wait for it would show up as a late report too
        t = perf_counter_ns()
        last = self.last_in
        if last:
            g = t - last
            if g > self.win_gap:
                self.win_gap = g
                if g > self.gap_max_ns:
                    self.gap_max_ns = g
            if g > 20_000_000:
                self.gaps20 += 1
                if g > 50_000_000:
                    self.gaps50 += 1
                    if g > 100_000_000:
                        self.gaps100 += 1
        self.last_in = t
        self.win_n += 1
        if not self.win_t0:
            self.win_t0 = t
        elif t - self.win_t0 >= 1_000_000_000:
            self.rate_hz = self.win_n * 1e9 / (t - self.win_t0)
            self.rate_gap_ns = self.win_gap
            self.win_t0, self.win_n, self.win_gap = t, 0, 0
        with self.lock:
            self._process(raw)

    def _process(self, raw: bytes) -> None:
        t0 = perf_counter_ns()
        sn = self.sniffer
        if sn is not None:          
            sn.feed(raw)
        cp = self.cp
        if cp is None:              
            return
        if cp is not self._seen:    # the control thread swapped the profile -> hot swap
            self._rebind(cp)
        parser = cp.parser
        
        if len(raw) < parser.min_len or (parser.rid is not None and raw[0] != parser.rid) \
                or (parser.sync is not None and raw[parser.sync[0]] != parser.sync[1]):
            self.dropped += 1
            return
        self.last_raw = raw

        # 1) PARSING: two C calls -> button mask + tuple of numeric fields.
        src, vals = parser.parse(raw)
        out = self.out
        ref = self.ref

        # 2) BUTTONS: XOR diff against the previous state; only the changed bits are touched.
        changed = src ^ self.src_prev
        if changed:
            self.src_prev = src
            table = cp.bit_targets
            turbo = cp.turbo
            macros = cp.macros
            while changed:
                low = changed & -changed            
                changed ^= low
                bit = low.bit_length() - 1
                if macros and bit in macros:
                    self._macro_edge(bit, bool(src & low), t0, macros[bit][0])
                    continue
                targets = table[bit]
                if targets is None:
                    continue
                if turbo and bit in turbo:
                    self._turbo_edge(bit, targets, bool(src & low), t0, turbo[bit])
                    continue
                self._hold(targets, bool(src & low))

        # 3) AXES: sticks (deadzone + curve), gyro, triggers.
        left, right = cp.left, cp.right
        lx, ly = left.apply(vals) if left is not None else (0.0, 0.0)
        rx, ry = right.apply(vals) if right is not None else (0.0, 0.0)
        gyro = cp.gyro
        if gyro is not None and gyro.to_mouse:
            mx, my = gyro.mouse(vals, src, t0)
            if mx or my:
                out.move_mouse(mx, my)
        elif gyro is not None:
            gx, gy = gyro.apply(vals, src)
            if gx or gy:
                if gyro.to_right:
                    rx += gx
                    ry += gy
                else:
                    lx += gx
                    ly += gy
        if cp.swap_sticks:
            lx, ly, rx, ry = rx, ry, lx, ly
        tl, tr = cp.trig_l, cp.trig_r
        lt = rt = 0
        if tl is not None:
            lt = tl.apply(vals)                     
            if cp.stages_l:
                self._stages(lt, cp.stages_l, self.st_l)
            lt = tl.out[lt]                         
        if tr is not None:
            rt = tr.apply(vals)
            if cp.stages_r:
                self._stages(rt, cp.stages_r, self.st_r)
            rt = tr.out[rt]
        if cp.swap_triggers:
            lt, rt = rt, lt
        if self.full_l and lt < self.full_l:        
            lt = self.full_l
        if self.full_r and rt < self.full_r:
            rt = self.full_r

        # float [-1,1] -> clamped int16 (gyro + stick sum may exceed the range)
        ax = (int(_clamp(lx) * 32767.0), int(_clamp(ly) * 32767.0),
              int(_clamp(rx) * 32767.0), int(_clamp(ry) * 32767.0), lt, rt)
        last = self.last
        ids = cp.axis_ids
        for k in range(6):                          
            v = ax[k]
            if v != last[k]:
                last[k] = v
                out.set_axis(ids[k], v)

        # 4) OUTPUT: one system call per report (all changes + SYN_REPORT).
        out.flush()

        # 5) STATS: processing latency statistics.
        dt = perf_counter_ns() - t0
        self.count += 1
        self.total_ns += dt
        if dt > self.max_ns:
            self.max_ns = dt
        b = dt // 1000
        self.hist[b if b < HIST_BUCKETS else HIST_BUCKETS - 1] += 1


def _clamp(v: float) -> float:
    return -1.0 if v < -1.0 else 1.0 if v > 1.0 else v
