"""Windows: hide the original gamepad from games automatically through HidHide (https://github.com/nefarius/HidHide).

The counterpart of input/hide_linux.py: ``apply()`` when a session starts, ``release()`` when it ends. HidHide is a driver
(installed once, system-wide); it is controlled with HidHideCLI.exe, which needs administrator rights:

  1. ``--app-reg``   the programs that may still see hidden devices (this Python: the venv launcher AND the base interpreter),
  2. ``--dev-hide``  every HID interface of the physical device (instance path),
  3. ``--cloak-on``  switch hiding on.

On release only the devices this session hid are un-hidden (devices the user hid by hand stay hidden).
Already running games keep the handle they opened: restart them (or replug the gamepad) after the first hide.

WARNING: not verified on real Windows by the author; it follows the HidHide documentation.
"""
from __future__ import annotations

import logging
import os
import shutil
import subprocess
from typing import Callable, List, Optional

from ..i18n import tr
from ..tools.hidhide import instance_path, python_exes
from .hide_linux import HideResult

log = logging.getLogger("gamepad_remapd.hide_windows")

_CLI_DIRS = ("Nefarius Software Solutions\\HidHide\\x64", "Nefarius Software Solutions\\HidHide")


def find_cli(env: Optional[dict] = None, which: Callable = shutil.which, exists: Callable = os.path.isfile) -> Optional[str]:
    """HidHideCLI.exe is not on PATH after the installation: look in the usual folders too."""
    env = os.environ if env is None else env
    found = which("HidHideCLI")
    if found:
        return found
    for var in ("ProgramFiles", "ProgramW6432", "ProgramFiles(x86)"):
        base = env.get(var)
        for d in _CLI_DIRS if base else ():
            cand = os.path.join(base, d, "HidHideCLI.exe")
            if exists(cand):
                return cand
    return None


def is_admin() -> bool:
    try:
        import ctypes
        return bool(ctypes.windll.shell32.IsUserAnAdmin())          # type: ignore[attr-defined]
    except Exception:
        return False


class WinHider:
    def __init__(self, cli: Optional[str] = None, runner: Callable = subprocess.run, admin: Optional[Callable[[], bool]] = None,
                 python_exe: Optional[str] = None):
        self.cli = cli or find_cli()
        self.runner = runner
        self.admin = admin or is_admin
        self.python_exe = python_exe
        self.hidden: List[str] = []              # instance paths hidden by us (to un-hide on release)

    # ------------------------------------------------------------ CLI
    def _run(self, *args: str):
        return self.runner([self.cli, *args], capture_output=True, text=True, timeout=30)

    def _already_hidden(self) -> set:
        try:
            r = self._run("--dev-list")
            return {ln.strip().strip('"') for ln in (r.stdout or "").splitlines() if "\\" in ln}
        except Exception:
            return set()

    def apply(self, hid_paths: List[str]) -> HideResult:
        res = HideResult(mode="off")
        if not self.cli:
            res.mode, res.failed = "denied", [tr('HidHide is not installed (HidHideCLI.exe not found): https://github.com/nefarius/HidHide/releases')]
            return res
        if not self.admin():
            res.mode, res.failed = "denied", [tr('HidHide needs administrator rights: start the console "as administrator"')]
            return res
        ips = sorted({instance_path(p) for p in hid_paths})
        if not ips:
            res.mode = "none"
            return res
        before = self._already_hidden()
        try:
            steps = [("--app-reg", exe) for exe in python_exes(self.python_exe)]
            steps += [("--dev-hide", ip) for ip in ips] + [("--cloak-on",)]
            for st in steps:
                r = self._run(*st)
                if r.returncode != 0:
                    msg = ((r.stderr or r.stdout or "").strip() or f"exit code {r.returncode}")[:200]
                    res.failed.append(f"{' '.join(st)}: {msg}")
                    if st[0] == "--dev-hide":
                        continue
                    res.mode = "denied"
                    return res
                if st[0] == "--dev-hide":
                    res.nodes.append(st[1])
                    if st[1] not in before:
                        self.hidden.append(st[1])
        except Exception as e:  # noqa: BLE001  (a missing file, a timeout)
            res.mode, res.failed = "denied", [str(e)]
            return res
        res.mode = "hidden" if res.nodes and not res.failed else "partial" if res.nodes else "denied"
        return res

    def release(self) -> None:
        """Un-hide what we hid. The cloak and the app registration stay (they affect nothing without hidden devices)."""
        if not self.cli:
            return
        for ip in self.hidden:
            try:
                self._run("--dev-unhide", ip)
            except Exception:  # noqa: BLE001
                log.warning(tr('could not un-hide %s'), ip, exc_info=True)
        self.hidden = []
