"""``gamepad-remapd update``: installs the newest release of the program into the environment it runs from.

The same release source as ``install.sh`` (GitHub releases of the repository): the stable channel is ``releases/latest``, the canary
channel is the rolling ``canary`` pre-release. The channel is taken from the installed version (``.devN`` = canary) unless given.
Only the program is replaced: the config (profiles, devices) is never touched. A running user service is restarted afterwards.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Callable, Optional, Tuple

from ..i18n import tr

REPO = "CrystalGameYtm/OpenPad"
API = "https://api.github.com/repos/{repo}/releases/{what}"
DIST = "gamepad_remapd"


def installed_version() -> str:
    try:
        from importlib.metadata import version
        return version(DIST)
    except Exception:
        from .. import __version__
        return __version__


def channel_of(version: str) -> str:
    return "canary" if ".dev" in version else "stable"


def version_key(version: str) -> Tuple:
    """Order for plain releases ``1.2.3`` (a ``.devN`` / local part sorts before the release itself)."""
    base = re.split(r"[+]", version)[0]
    m = re.match(r"^(\d+(?:\.\d+)*)(?:\.dev(\d+))?", base)
    if not m:
        return ((0,), 0, 0)
    nums = tuple(int(x) for x in m.group(1).split("."))
    nums += (0,) * (4 - len(nums))
    return (nums, 0 if m.group(2) is not None else 1, int(m.group(2) or 0))


def http_get(url: str, accept: Optional[str] = None) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "gamepad-remapd-update", **({"Accept": accept} if accept else {})})
    with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 - https URLs of the release
        return r.read()


def find_release(channel: str, fetch: Callable = http_get, repo: str = REPO) -> Tuple[str, str, str]:
    """(version, wheel file name, download URL) of the newest wheel of the channel."""
    what = "tags/canary" if channel == "canary" else "latest"
    data = json.loads(fetch(API.format(repo=repo, what=what), "application/vnd.github+json"))
    for a in data.get("assets", []):
        name = a.get("name", "")
        if name.endswith(".whl"):
            m = re.match(rf"^{DIST}-([^-]+)-", name)
            if m:
                return m.group(1), name, a["browser_download_url"]
    raise ValueError(tr('the {0} release has no wheel file', channel))


def is_newer(current: str, candidate: str, channel: str) -> bool:
    if channel == "canary":
        return current != candidate            # a rolling build: any other build is "new"
    return version_key(candidate) > version_key(current)


def started_through_launcher() -> bool:
    """Windows: `gamepad-remapd.exe` (the console-script launcher) is a parent process that stays alive and keeps its own file
    locked, so pip cannot replace it ("WinError 32"). `python -m gamepad_remapd` has no such file running.
    """
    if os.name != "nt":
        return False
    import ntpath
    return not ntpath.basename(sys.argv[0]).lower().startswith("__main__")


def relaunch_detached(args: list, python: str = sys.executable, popen: Callable = subprocess.Popen) -> None:
    """Runs `python -m gamepad_remapd update ...` in a NEW console window and returns, so that this process (and the launcher
    above it) exits and releases gamepad-remapd.exe before pip replaces it.
    """
    line = " ".join([f'"{python}"', "-m", "gamepad_remapd", "update", *args]) + " & pause"
    popen(["cmd", "/c", line], creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0))


def update(channel: Optional[str] = None, check_only: bool = False, fetch: Callable = http_get, runner: Callable = subprocess.run,
           out=print, python: str = sys.executable, prefix: Optional[str] = None, relaunch: bool = True) -> int:
    if (prefix or sys.prefix) == sys.base_prefix:
        out(tr('This copy was not installed by install.sh (no private environment). Update it the way you installed it, for example: pip install --upgrade gamepad_remapd'))
        return 1
    if relaunch and started_through_launcher():
        out(tr('Windows: the update continues in a new window (gamepad-remapd.exe cannot replace itself while it runs). Close any running gamepad-remapd first.'))
        relaunch_detached((["--canary"] if channel == "canary" else ["--stable"] if channel == "stable" else []) + (["--check"] if check_only else []))
        return 0
    current = installed_version()
    channel = channel or channel_of(current)
    try:
        version, name, url = find_release(channel, fetch)
    except Exception as e:  # network, JSON, no release
        out(tr('Could not get the {0} release from GitHub: {1}', channel, e))
        return 1
    if not is_newer(current, version, channel):
        out(tr('Already up to date: {0} ({1})', current, channel))
        return 0
    out(tr('New version: {0} (installed: {1}, channel: {2})', version, current, channel))
    if check_only:
        out(tr('Run  gamepad-remapd update  to install it.'))
        return 0
    with tempfile.TemporaryDirectory() as tmp:
        wheel = Path(tmp) / name
        try:
            wheel.write_bytes(fetch(url))
        except Exception as e:
            out(tr('Download failed: {0}', e))
            return 1
        uri = wheel.resolve().as_uri()       # "+" in the file name must be percent-encoded
        pip = [python, "-m", "pip", "install", "--quiet", "--upgrade", "--disable-pip-version-check"]
        if runner([*pip, f"{DIST}[web,speed] @ {uri}"], check=False).returncode:
            if runner([*pip, f"{DIST}[web] @ {uri}"], check=False).returncode:
                out(tr('pip could not install the new version (the message is above); the installed one is unchanged'))
                if os.name == "nt":
                    out(tr('Windows: "used by another process" means a gamepad-remapd is still running: close it (and its console window) and try again.'))
                return 1
            out(tr('(the optional speed-up package could not be installed, continuing without it)'))
    out(tr('Updated to {0}.', version))
    _refresh_completion(runner, out, python)
    _check_system_files(runner, out, python)
    _restart(runner, out)
    return 0


def _refresh_completion(runner: Callable, out, python: str) -> None:
    """The new version may have new commands: rewrite the completion files that were installed earlier (the NEW code does it)."""
    try:
        from .completion import install_path
        if any((p := install_path(sh)) is not None and p.is_file() for sh in ("fish", "bash", "zsh")):
            runner([python, "-m", "gamepad_remapd", "completion", "--install"], check=False, capture_output=True)
    except Exception:  # noqa: BLE001  (a cosmetic step: never fail the update)
        pass


def _check_system_files(runner: Callable, out, python: str) -> None:
    """The new version may ship newer udev rules etc.; they are only installed by `install-system` (needs sudo)."""
    if os.name != "posix":
        return
    try:
        r = runner([python, "-m", "gamepad_remapd", "install-system", "--check"], check=False)
    except OSError:
        return
    if getattr(r, "returncode", 0) == 1:
        out(tr('The system files (udev rules, ...) are outdated: run  gamepad-remapd install-system  and replug the gamepad.'))


def _refresh_user_unit(runner: Callable, out) -> None:
    """An installed user unit is a copy: bring it up to date with the packaged one (it changed more than once)."""
    from . import install_system as ins
    path = ins.user_unit_path()
    try:
        if path.exists() and path.read_text(encoding="utf-8") != ins.unit_text():
            path.write_text(ins.unit_text(), encoding="utf-8")
            runner(["systemctl", "--user", "daemon-reload"], check=False)
            out(tr('The user service file was updated.'))
    except OSError as e:
        out(tr('Could not update the user service file: {0}', e))


def _restart(runner: Callable, out) -> None:
    if os.name != "posix":
        out(tr('Restart the program to use the new version.'))
        return
    _refresh_user_unit(runner, out)
    r = runner(["systemctl", "--user", "try-restart", "gamepad-remapd.service"], check=False)
    if getattr(r, "returncode", 1) == 0:
        out(tr('The user service was restarted (if it was running).'))
    if Path("/etc/systemd/system/gamepad-remapd.service").exists():
        from . import setup_hide
        if setup_hide.unit_needs_env():
            out(tr('The hiding service file is outdated (it can fail to start under SELinux). Fix:  sudo sed -i \'s|^ExecStart=|ExecStart=/usr/bin/env |\' /etc/systemd/system/gamepad-remapd.service && sudo systemctl daemon-reload && sudo systemctl restart gamepad-remapd'))
        else:
            out(tr('The hiding service runs the old version until you restart it:  sudo systemctl restart gamepad-remapd'))
    out(tr('If the program runs in a terminal, stop it (Ctrl+C) and start it again.'))
