# Portable mode (run without installing)

Linux: this page, up to "Limits". Windows: [the section at the end](#windows).

An alternative to `install.sh`: everything lives in **one folder** that you can copy, move to a USB stick or delete.
Nothing is written to `~/.local`, no service is created, your own `~/.config/gamepad-remapd` is not touched.

What stays the same: Linux still needs permission to open `/dev/hidraw*` and `/dev/uinput` (step 4), and the program
does not start by itself at login.

## 1. Make the folder

You need Python 3.11+. Download the wheel (`gamepad_remapd-*.whl`) from the
[Releases](https://github.com/CrystalGameYtm/OpenPad/releases) page, then (bash, zsh and fish):

```sh
mkdir -p ~/openpad-portable && cd ~/openpad-portable
python3 -m venv venv
./venv/bin/pip install "/path/to/gamepad_remapd-X.Y.Z-py3-none-any.whl[web]"
mkdir -p data
```

If `python3 -m venv` says "No module named venv" or "ensurepip is not available": install the missing piece
(Debian/Ubuntu: `sudo apt install python3-venv`; Fedora has it built in), or use **virtualenv** instead (next section), or the
no-venv way in "Without venv" below.

`[web]` adds `aiohttp` for the Web UI. Without a network on the target machine: on a machine that has one run
`pip download "gamepad_remapd-X.Y.Z-py3-none-any.whl[web]" -d wheels/`, copy `wheels/` over and install with
`./venv/bin/pip install --no-index --find-links wheels "gamepad_remapd-X.Y.Z-py3-none-any.whl[web]"`.

## 2. A launcher that keeps the settings in the folder

The variable `GAMEPAD_REMAPD_HOME` (or `--config-dir`) tells the program where to keep profiles, calibrated layouts,
`daemon.json`, the saved state and the sign-in tokens. Point it to `data/` next to the launcher.

Create `run.sh` (works from any shell, including fish, because it is executed by bash):

```sh
#!/usr/bin/env bash
here="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
export GAMEPAD_REMAPD_HOME="$here/data"
exec "$here/venv/bin/gamepad-remapd" "$@"
```

```sh
chmod +x run.sh
./run.sh serve            # the daemon + the Web UI, stop with Ctrl+C
./run.sh link             # the sign-in link of the Web UI
./run.sh list             # is the gamepad found?
```

Every command from [cli.md](cli.md) works the same way (for example `./run.sh calibrate /dev/hidrawN --save`). `logs` does not apply: there is no service, the log is the terminal.

## 3. Moving the folder

A virtual environment remembers its own path, so `venv/` does not survive a move or a copy. Everything you care about is in
`data/` (profiles, layouts, settings): copy that, and create a new `venv/` in the new place (step 1).

## 4. Permissions (once per computer)

Opening the gamepad needs the udev rules and the `uinput` module. This is a system-wide step, so it is the one thing that is
not portable:

```sh
./run.sh install-system     # asks for sudo; log out and in afterwards
```

A computer where the program was ever installed with `install.sh` already has this and needs nothing more.

## Alternative: virtualenv

`virtualenv` is a separate package that does the same job as `python -m venv` and does not need the `venv` module of your Python.
The folder may be called `venv` (as above) or `.venv`; just use the same name everywhere, including in `run.sh`.

```sh
python3 -m pip install --user virtualenv      # once (Debian/Ubuntu: pipx install virtualenv, or apt install python3-virtualenv)
python3 -m virtualenv .venv
./.venv/bin/pip install "/path/to/gamepad_remapd-X.Y.Z-py3-none-any.whl[web]"
```

then in `run.sh` replace `venv/bin` with `.venv/bin`.

## Without venv

See "Without venv (if `venv` is not available)" in the Windows section: `pip install --target lib ...` plus `PYTHONPATH` works on Linux too.

## Limits

* **One daemon per user at a time.** If the installed service (or another copy) is running, `serve` stops with
  "another gamepad-remapd is already running". Stop the other one first (`systemctl --user stop gamepad-remapd`).
* **Hiding the original gamepad** (`setup-hide`) writes a system service and udev rules, which point to the Python of the
  folder it was run from. Use it only if the folder stays where it is.
* **No updates by the program:** `update` is for the installed copy. To update, install a newer wheel into `venv/`
  (`./venv/bin/pip install --upgrade <new wheel>`); `data/` is kept.

## Windows

The idea is the same: one folder with a virtual environment and a `data` folder; the settings are redirected there with
`GAMEPAD_REMAPD_HOME`. Without it the program keeps its settings in `%APPDATA%\gamepad-remapd`.

> The Windows part has only been tested with simulations, not on real Windows (see [STATUS.md](STATUS.md)). Treat the steps
> below as the intended way and report what differs.

### What you need first

| Needed | Portable? | Notes |
|--------|-----------|-------|
| Python 3.11+ (64-bit), **a normal installer from python.org** | no, installed once | Check with `py -3 --version`. Prefer 3.12 or 3.13 (what CI tests); a very new release may have no ready `hidapi`/`vgamepad` wheels yet. The "embeddable zip" package does **not** work: it has no `venv` and no `pip`. |
| [ViGEmBus](https://github.com/nefarius/ViGEmBus/releases) driver | no, **system-wide**, needs administrator and a restart | It makes the virtual Xbox 360 gamepad. Without it the program cannot present a gamepad to games. |
| HidHide (optional) | no, system-wide | Only to hide the original gamepad from games. |

So "portable" on Windows means: no installer for the program itself and no files outside the folder, **not** a computer without the driver.

### 1. Make the folder

Download the wheel (`gamepad_remapd-*.whl`) from the Releases page. In PowerShell or `cmd`:

```bat
mkdir C:\openpad-portable
cd C:\openpad-portable
py -3.13 -m venv venv
venv\Scripts\pip install "C:\path\to\gamepad_remapd-X.Y.Z-py3-none-any.whl[windows]"
mkdir data
```

`venv` here is the **name of the folder to create** (`python -m venv` alone is not a command). If it fails with
`No module named venv`, your Python was installed without that part (a custom or "embeddable" install): re-run the python.org installer
(Modify / Repair, keep "pip" ticked, and tick "py launcher"), or use "Without venv" below.

`[windows]` pulls in `aiohttp` (Web UI), `hidapi` (reading the gamepad) and `vgamepad` (the virtual gamepad). Offline: on a computer with
a network run `venv\Scripts\pip download "<wheel>[windows]" -d wheels`, copy `wheels\`, then install with
`pip install --no-index --find-links wheels "<wheel>[windows]"`.

### 2. The launcher

Create `run.bat` in the same folder:

```bat
@echo off
set "GAMEPAD_REMAPD_HOME=%~dp0data"
"%~dp0venv\Scripts\python.exe" -m gamepad_remapd %*
```

```bat
run.bat serve       rem the daemon + the Web UI, stop with Ctrl+C
run.bat link        rem the sign-in link of the Web UI
run.bat list        rem is the gamepad found?
```

PowerShell alternative (`run.ps1`): `$env:GAMEPAD_REMAPD_HOME = "$PSScriptRoot\data"; & "$PSScriptRoot\venv\Scripts\python.exe" -m gamepad_remapd @args`
(run it as `powershell -ExecutionPolicy Bypass -File .\run.ps1 serve` if scripts are blocked).

`python -m gamepad_remapd` is used instead of `gamepad-remapd.exe` on purpose: the `.exe` launcher stays locked while the program runs, so pip could not update it (`WinError 32`).

Keep the console window open: closing it stops the program. There is no service and no autostart; if you want one, put a shortcut to
`run.bat serve` in `shell:startup`.

### 3. Moving the folder

Copy `data\`, then recreate `venv\` in the new place (step 1): a virtual environment stores absolute paths. The folder may be on a USB
stick (the speed of reading from it does not matter after start); the drive letter can change, `run.bat` uses its own location.

### Alternative: virtualenv (`.venv`)

If `python -m venv` does not work, `virtualenv` does the same without the `venv` module (it only needs `pip`):

```bat
py -3.13 -m pip install virtualenv
py -3.13 -m virtualenv .venv
.venv\Scripts\pip install "C:\path\to\gamepad_remapd-X.Y.Z-py3-none-any.whl[windows]"
mkdir data
```

Use `.venv\Scripts\python.exe -m gamepad_remapd` in `run.bat` instead of `venv\Scripts\...`. The folder name is up to you (`venv` or `.venv`), only keep it
the same in the launcher. If even `pip` is missing (`No module named pip`), repair the Python installation as described above.

### Without venv (if `venv` is not available)

Install the packages into a plain folder instead and run the module directly. Same `data\` folder, a different launcher:

```bat
py -3.13 -m pip install --target "C:\openpad-portable\lib" "C:\path\to\gamepad_remapd-X.Y.Z-py3-none-any.whl[windows]"
```

`run.bat`:

```bat
@echo off
set "GAMEPAD_REMAPD_HOME=%~dp0data"
set "PYTHONPATH=%~dp0lib"
py -3.13 -m gamepad_remapd %*
```

This still needs Python (with `pip`) on the computer, and `lib\` is tied to that Python version (3.13 here): do not run it with another one.
On Linux the same works with `python3 -m pip install --target lib ...` and `PYTHONPATH="$here/lib" exec python3 -m gamepad_remapd "$@"`.

### Windows limits

* **Ports are fixed:** the control port `127.0.0.1:8764` and the Web UI port `8765`. A second copy (for example the installed one
  and the portable one) cannot start while the first runs. To run both, give the second different ports in its `data\daemon.json`
  (`"web_port"` and `"control_endpoint": "tcp:127.0.0.1:8766"`). There is no "already running" lock on Windows.
* **Hiding the original gamepad** is done automatically by the HidHide driver (system-wide, not part of the folder) when "Hide the original from games"
  is on (it is by default). Requirements: HidHide installed, and the console started **as administrator** (`run.bat serve`; `--privileged` only
  checks this and warns, it does not elevate). Close and reopen the game/emulator after the first hide: a program that already opened
  the gamepad keeps seeing it. If something goes wrong the Web UI (Device tab) shows the reason; `run.bat hidhide --vid-pid VID:PID --undo`
  (administrator) un-hides the gamepad again. HidHide remembers the Python of this folder: after moving the folder run `serve` once more.
* **Updating:** `run.bat update` (close every running copy first). If you started the program through `gamepad-remapd.exe`, the update continues in a new window by itself. `data\` is kept.
* Keys and mouse targets work through `SendInput`; some games running as administrator ignore them unless the program is started as
  administrator too.
