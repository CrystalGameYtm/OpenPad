# Changelog

## Unreleased
- **No more "half-dead" daemon** (the process and the Web UI alive, the pad gone, xpad not back): (1) closing a session always closes the device — a failing "restore the hidden original" step used to abort the teardown before the USB interface was released, so xpad never returned; (2) the live-state loop of the Web UI survives an exception; (3) if a core loop (device scan, live view) ever ends by itself, the daemon logs it as CRITICAL and exits so that systemd restarts it.
- **A pad is no longer left without a driver after a hard crash of the daemon (direct-USB mode)**: when the daemon dies (SIGKILL, a crash, OOM) the kernel drops its usbfs claim but nobody re-binds `xpad`, so the pad had no event node until it was replugged. Now: `gamepad-remapd usb-reattach` gives such pads back to xpad; the daemon does it at start (when it reads through xpad); the systemd unit runs it after ANY end of the service (`ExecStopPost`).
- **Fix (unit)**: the wait for `/run/user/<uid>` had `$` in `ExecStartPre`, which systemd expands itself; it is rewritten without `$` (`timeout 120 sh -c 'until [ -d … ]; do sleep 1; done'`).
- The daemon enables `faulthandler`: a hard crash (SIGSEGV/SIGABRT in a native library) now leaves a trace of every thread in the log instead of a silent death.
- **A second daemon is refused** (an flock on `/dev/shm/gamepad-remapd-<uid>.lock`, released by the kernel when the process dies; deliberately NOT in `/run/user/<uid>`, which logind wipes when the last session ends, taking the socket and the lock of a still-running service with it): two daemons on the same pad detach the kernel driver and claim the USB interface over and over, kicking each other out. The existing "socket answers" check did not catch a live daemon whose socket was gone. `daemon` now reports it instead of a traceback.
- **Fix: slow stop of the daemon (24 s in a real log, minutes at a reboot)**: since Python 3.12 `Server.wait_closed()` waits for every connected client, and the Web UI process keeps a connection to the daemon open for its whole life, so the daemon could not finish stopping until the Web process had shut down (aiohttp waits for open browser streams). The control server now closes its clients itself and waits at most 3 s.
- **Fix: noisy start of the hiding service at boot**: `/run/user/<uid>` does not exist before login, so the service failed and restarted ~7 times ("Permission denied: '/run/user/1000'"). The unit now waits for the directory first (`ExecStartPre`).
- **Fix: a hang while stopping the daemon**: the shutdown has an 8 s watchdog (the process exits anyway), and the handover to the hiding service (`Set up hiding` in the Web UI) kills the old daemon with SIGKILL if it is still alive after 10 s instead of waiting 30 s and then starting a second daemon next to it.
- **Fix: the hiding system service did not start on Fedora (SELinux)**: `status=203/EXEC … Permission denied` — systemd may not follow the venv's `python3` symlink in `$HOME` (`user_home_t`). The unit now has `ExecStart=/usr/bin/env <python> -m gamepad_remapd serve`. An already installed unit is not rewritten: `update` notices the old form and prints the one-line fix (running "Set up hiding" again also rewrites it).
- **`gamepad-remapd logs`** (`-n N`, `--no-follow`): shows the daemon log from the right place (the system service if installed, else the user service) instead of remembering `journalctl -u` vs `journalctl --user -u`.
- The log no longer says "hiding is DISABLED… SDL will see the original too" for a pad read directly over USB (it says there is nothing to hide).
- Web UI: when the pad is read directly over USB the "Hide the original gamepad" card says there is nothing to hide instead of offering "Set up hiding" (which restarted the daemon for nothing).
- **Outdated system files are noticed**: `gamepad-remapd install-system --check` compares the installed udev rules / modules / limits with the ones shipped in this version (exit code 1 if they differ, no root needed). `update` runs it after installing and tells you to run `install-system` (an update never touched `/etc`, so a new feature such as the direct-USB mode could lack its rule); the Web UI card "How the pad is read" shows the same hint, and `GET /api/system` has `stale_system_files`.
- **Web UI: switch "xpad / directly over USB"** (Device tab, Linux, Xbox 360-protocol pads): saves `xinput_backend` into `daemon.json` (new API `PUT /api/system/option`, only whitelisted keys, other keys and comments are kept) and offers "Restart now" (`POST /api/system/restart`, works when the daemon is the systemd user service; otherwise it shows the command). `system_info` reports the active and the saved value. With "usb" but no access to `/dev/bus/usb/BBB/DDD` the pad was silently read through xpad: now the log warns once per node and the card shows which node is denied and what to do.
- **Fix**: the `release` workflow no longer fails when the release was already created by hand on the Releases page (it uploads the files into it).
- **Easier update**: `gamepad-remapd update` (`--check`, `--canary`, `--stable`) downloads the newest release of the channel from GitHub, installs it with the program's own pip and restarts the user service; your config is untouched. **Fix**: `--version` printed a fixed `0.1.0`; it now reads the installed package version.
- **Fix**: "Set up hiding" in the Web UI failed with "pkexec must be setuid root" when the daemon ran as the user service: the unit had `NoNewPrivileges=yes` (which makes setuid `pkexec` refuse to work) and `ProtectSystem=strict` (the elevated child could not write `/etc`). Those sandbox options are removed from the user unit; `install-service` now also restarts a running service so the new unit takes effect.
- **Tailwind CSS for the Web UI**: the stylesheet is now built from `frontend/css/` (tokens, base, layout, components, responsive) with Tailwind v4 (no preflight, so the look is unchanged); `npm run build:css` in `frontend/` writes `web/static/app.css`; canary/release workflows build it before the wheel, `ci.yml` checks that it builds. The built `web/static/app.css` is no longer committed (`.gitignore`); CI builds it, and a fresh clone needs `cd frontend && npm install && npm run build:css` once. Source scanning is off (`source(none)`): scanner-generated utilities such as `.inline`/`.grow` overrode component classes; utilities are opt-in via `@source inline(...)` in `frontend/css/app.css`.
- **Web UI code structure**: the 900-line `app.js` is split into ES modules in `web/static/js/` (`main`, `dom`, `state`, `api`, `data`, `header`, `tabs`, `widgets`, `diagram` and one `tab-*` module per tab); behaviour unchanged. See `docs/development.md`.
- **Diagnostic tools moved out of the program**: `sniff`, `monitor`, `rumble-test`, `sdl-rumble`, `testpage`, `handshake-probe` and `bench` are no longer subcommands of `gamepad-remapd`; they are scripts in the repository's `tools/` folder (`python tools/sniff.py ...`), see `docs/tools.md`. `hidhide`, `sdl-list`, `calibrate`, `autolayout`, `setup-hide` etc. stay in the program. Shared pieces moved into the package (`logic.autolayout.find_layout`, `tools/sdl.py`); the test page files are in `tools/testpage_web/`.
- **No run-from-sources mode**: generated systemd units, `pkexec`/`sudo` re-executions and hint texts no longer set `PYTHONPATH`/`WorkingDirectory` or suggest `env PYTHONPATH=src python3 -m ...`; the program always runs as an installed package (a release or `pip install -e .`). CI installs the package before running the tests.
- **Fix**: a second `serve` while the daemon already runs (for example as the user service) prints how to get the Web UI link and how to stop the service instead of a traceback.
- **Fix**: `install.sh` failed with "No such file" for wheels whose name contains `+` (canary versions): the file name is now taken decoded from the release data and passed to pip as a properly encoded `file://` URL; a failed install no longer reports the optional speed-up package as the cause.
- **Installation only from a release**: `install.sh` is now a release asset (canary and `v*` tags, new workflow `release.yml`) that downloads the wheel from GitHub; no clone or build is needed. The Linux system steps moved into the program: `gamepad-remapd install-system` (udev rules, `uinput`, real-time limits, group `input`; asks for sudo itself; `--uninstall`) and `gamepad-remapd install-service` (systemd user service with the real path of the program; `--no-start`, `--uninstall`). The files live in the package (`gamepad_remapd/data/`), `packaging/linux/` is gone. Fixes: the installer no longer depends on the executable bit of a file inside an archive, and adds `~/.local/bin` to the PATH of fish.
- **Hiding from the Web UI**: the "Set up hiding" button (Device tab) asks the desktop's polkit for a password (`pkexec`), installs the udev rules and the privileged systemd service, then the unprivileged daemon exits and the service takes over (the page reloads by itself); "Remove hiding setup" in the System tab. New API `POST /api/system/setup-hide` (`{vid, pid, uninstall}`), hidden CLI flag `setup-hide --handover PID`; `PKEXEC_UID` is honoured to find the real user. Without pkexec / a polkit agent the page shows the terminal command.
- **Fix**: `daemon.py` used `time` and `threading` without importing them (the Web child's parent watch crashed at import).
- Web UI: clicking the D-pad on the diagram also works for layouts that name it `PAD_UP`… (not only `DPAD_UP`…).
- **Fix**: the `setup-hide --service` systemd service exited at once and restarted in a loop: `serve` saw the service as "already running" (itself) and quit with status 0, so hiding never worked. The service's own process is no longer counted.
- **Easier installation (Linux)**: `./install.sh` in the repository root does everything in one go (private venv in `~/.local/share/gamepad-remapd`, `~/.local/bin/gamepad-remapd`, udev/uinput/group through one `sudo`, systemd user service; `--no-service`, `--no-system`, `--uninstall`). New command `gamepad-remapd link` prints the Web UI sign-in link. README rewritten shorter; translation and D-pad/output-protocol details moved to `docs/development.md`.
- **Web UI**: the gamepad diagram is clickable (a click selects the input; the table row, the input chip and a new detail card with the target editor stay in sync; chips and rows work from the keyboard), an "unsaved changes" marker with a highlighted Save button, and an "auto-detected layout" badge. See `docs/ui-concept.md`.
- **Security fixes** (from an external review):
  - `hidden.json` (restoring permissions after a crash) was trusted blindly while the daemon may hold `CAP_FOWNER`: a process of the same
    user could make it `chmod` any file (`/etc/shadow` …). Now only `/dev/hidrawN` and `/dev/input/{event,js}N` that are character devices
    are touched, only with plain permission bits, and a state file or directory that others can write, or that belongs to another user, is ignored.
    The file is written atomically with mode 0600.
  - The runtime directory fallback (`/tmp/gamepad-remapd-<uid>`) is created with mode 0700 and refused if it belongs to another user or is a
    symbolic link; `/run/user/<uid>` is preferred when `XDG_RUNTIME_DIR` is not set.
  - The Web UI/API now needs a token (`<config>/web.token`, cookie or `Authorization: Bearer`), also for `/ws`; the daemon prints a one-time
    sign-in link. `"web_auth": false` restores the old behaviour. **Existing bookmarks of `http://127.0.0.1:8765/` need the link once.**
- New opt-in input backend `xusb`: `"xinput_backend": "usb"` in `daemon.json` reads wired Xbox 360-protocol XInput pads
  directly over USB (usbfs), without the kernel `xpad` driver (which can hang after a replug). Rumble goes through the OUT endpoint.
  Falls back to evdev when usbfs is not accessible. Input and rumble confirmed on a real pad (Flydigi Direwolf 3, XInput mode; rumble needs a good USB port, not a USB 2.0 hub); rebinding `xpad` after a crash not yet verified. udev rule added for access.
- Documentation in `docs/`: architecture, configuration, command-line, profiles, layouts, calibration, control protocol / Web API,
  troubleshooting, development. Fixed `list -v` in the Windows notes (`-v` goes before the command).
- Daemon/CLI messages are translatable too: English source text in code + `messages/<code>.json` catalogs (built-in `uk`,
  user overrides in `<config>/messages/`); language from `"language"` in `daemon.json` (`auto` = English; the web page follows the browser picker).
  The API now reports "not found" as code `not_found` (HTTP 404) independent of the message language.
- Web UI translations are now JSON files (`web/static/locales/*.json`, built-in `en` and `uk`; user files in `<config>/locales/`).
  The language comes from the header picker, `"language"` in `daemon.json`, or the browser. Applies to the main UI and the test page.
- CI: rolling `canary` pre-release built from `main` after the tests pass (`.github/workflows/canary.yml`).
- Triggers: sensitivity, travel inversion, `analog` / `digital` (+`threshold`) / `off` modes, two-stage actions
  `stages.soft|full` (button/key/mouse, thresholds with hysteresis), `button_value` — the LT/RT value while a button
  mapped to LT/RT is held.
- Web UI reworked: tabs Device / Buttons / Sticks / Triggers / Gyro / Profiles / Diagnostics / System;
  the profile bar (apply/save) is always at the top; responsive layout for phones.
- Functions that were previously CLI-only are now in the GUI: sdl-list, unhide, udev-rules, hidhide, keyboards, check
  (profile check), autolayout (layout from the descriptor), rumble-test (simple test), profile import/export/delete,
  JSON editor. New APIs: /api/system*, /api/profiles-check, /api/devices/{id}/autolayout|rumble.

## 0.2.0 — November 2026
* Remapping gamepad → keyboard keys and mouse (`KEY_*`, `MOUSE_*`), virtual keyboard (uinput / SendInput).
* D-pad as buttons mode (`dpad_mode: "buttons"`).
* Rumble: DS4 over Bluetooth (report `0x11` + CRC-32), `rumble-test`, `sdl-rumble`.
* Gyro: live °/s in the UI, zero calibration (`gyro.bias`).
* Web UI: "Protocol" tab (protocol description, device mode, output protocol, hiding the original); ML/MR removed from the UI.
* Output protocol per device: XInput emulation (recommended), native DS4 / DInput (experimental, with warnings).
* Hiding of the original rewritten: all nodes of the physical device (hidraw/event/js) are closed, tracked and restored;
  `setup-hide`, `unhide`, `sdl-list`, `serve --privileged`.
* Linux: udev rules for Bluetooth hidraw, friendlier messages and backoff when permissions are missing.
* Windows (basic, not verified on hardware): ViGEm, SendInput, HidHide, built-in WinAPI HID backend without hidapi.

## 0.1.0
* First public state: hidraw/evdev/hidapi → uinput, layouts, calibration, Web UI, profiles, udev.
