"""Linux installation steps that used to live in shell scripts, now part of the package (so a release is self-contained):

* ``install-system`` (root): udev rules (access to hidraw / uinput / USB for the desktop user), loading of the ``uinput`` module,
  real-time limits, the ``input`` group;
* ``install-service`` (the user): the systemd *user* service that starts the daemon at login.
"""
from __future__ import annotations

import os
import shlex
import subprocess
import sys
from pathlib import Path
from typing import Callable, List, Optional, Tuple

from ..i18n import tr

DATA = Path(__file__).resolve().parents[1] / "data"
# (file in the package, destination relative to the root)
SYSTEM_FILES: List[Tuple[str, str]] = [
    ("70-gamepad-remapd.rules", "etc/udev/rules.d/70-gamepad-remapd.rules"),
    ("modules-load.conf", "etc/modules-load.d/gamepad-remapd.conf"),
    ("limits.conf", "etc/security/limits.d/99-gamepad-remapd.conf"),
]
UNIT_NAME = "gamepad-remapd.service"


def valid_user(name: str) -> bool:
    """A conservative user-name check (it goes to usermod)."""
    import re
    return bool(re.fullmatch(r"[a-z_][a-z0-9_.-]{0,31}", name or ""))


def install_system(user: Optional[str], root: Path = Path("/"), runner: Callable = subprocess.run, out=print) -> int:
    if user and not valid_user(user):
        raise ValueError(tr('invalid user name: {0}', user))
    for src, dst in SYSTEM_FILES:
        target = root / dst
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text((DATA / src).read_text(encoding="utf-8"), encoding="utf-8")
        os.chmod(target, 0o644)
        out(tr('written {0}', target))
    if runner(["modprobe", "uinput"], check=False).returncode:
        out(tr('WARNING: could not load uinput (a kernel without CONFIG_INPUT_UINPUT?)'))
    if user:
        if runner(["getent", "group", "input"], check=False, stdout=subprocess.DEVNULL).returncode:
            runner(["groupadd", "--system", "input"], check=False)
        runner(["usermod", "-aG", "input", user], check=False)
        out(tr('User {0} added to the group input (log out and back in to apply it).', user))
    runner(["udevadm", "control", "--reload"], check=False)
    runner(["udevadm", "trigger", "--subsystem-match=hidraw", "--subsystem-match=misc", "--subsystem-match=usb"], check=False)
    out(tr('Done. Check: getfacl /dev/uinput /dev/hidraw*'))
    return 0


def stale_files(root: Path = Path("/")) -> List[str]:
    """System files that are missing or differ from the ones shipped in this version of the program (after an update the
    rules in /etc stay as they were: a new feature may need the new ones). Empty list = up to date."""
    out = []
    for src, dst in SYSTEM_FILES:
        target = root / dst
        try:
            same = target.read_text(encoding="utf-8") == (DATA / src).read_text(encoding="utf-8")
        except OSError:
            same = False
        if not same:
            out.append("/" + dst)
    return out


def uninstall_system(root: Path = Path("/"), runner: Callable = subprocess.run, out=print) -> int:
    for _, dst in SYSTEM_FILES:
        t = root / dst
        if t.exists():
            t.unlink()
            out(tr('removed {0}', t))
    runner(["udevadm", "control", "--reload"], check=False)
    return 0


def executable_path() -> str:
    """How the service starts the program: the console script next to this Python, otherwise `python -m`."""
    script = Path(sys.executable).with_name("gamepad-remapd")
    if script.exists():
        return shlex.quote(str(script)) if " " in str(script) else str(script)
    return f"{shlex.quote(sys.executable)} -m gamepad_remapd"


def unit_text(exe: Optional[str] = None) -> str:
    return (DATA / UNIT_NAME).read_text(encoding="utf-8").replace("{exe}", exe or executable_path())


def user_unit_path(home: Optional[Path] = None) -> Path:
    base = Path(os.environ["XDG_CONFIG_HOME"]) if os.environ.get("XDG_CONFIG_HOME") and home is None else (home or Path.home()) / ".config"
    return base / "systemd" / "user" / UNIT_NAME


def install_service(start: bool = True, home: Optional[Path] = None, runner: Callable = subprocess.run, out=print) -> int:
    path = user_unit_path(home)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(unit_text(), encoding="utf-8")
    out(tr('written {0}', path))
    runner(["systemctl", "--user", "daemon-reload"], check=False)
    r = runner(["systemctl", "--user", "enable", *(["--now"] if start else []), UNIT_NAME], check=False)
    if r.returncode:
        out(tr('WARNING: {0} -> code {1}', "systemctl --user enable", r.returncode))
        return 1
    if start:  # `enable --now` leaves an already running service on the old unit text
        runner(["systemctl", "--user", "restart", UNIT_NAME], check=False)
    return 0


def uninstall_service(home: Optional[Path] = None, runner: Callable = subprocess.run, out=print) -> int:
    runner(["systemctl", "--user", "disable", "--now", UNIT_NAME], check=False)
    path = user_unit_path(home)
    if path.exists():
        path.unlink()
        out(tr('removed {0}', path))
    runner(["systemctl", "--user", "daemon-reload"], check=False)
    return 0
