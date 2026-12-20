# Command-line reference

```sh
gamepad-remapd [--config FILE] [--config-dir DIR] [-v] [--version] <command> [options]
python -m gamepad_remapd <command> ...          # the same, in the environment where the program is installed
```

Without a command the program prints the help and exits. Command output and `--help` are in English unless
`language` in `daemon.json` is set to another language (see [Configuration](configuration.md)).

## Global options

| Option | Default | Meaning |
|--------|---------|---------|
| `--config FILE` | `<config dir>/daemon.json` | Path to `daemon.json`. |
| `--config-dir DIR` | `$GAMEPAD_REMAPD_HOME`, else `$XDG_CONFIG_HOME/gamepad-remapd` (`~/.config/gamepad-remapd`; `%APPDATA%\gamepad-remapd` on Windows) | Directory with `profiles/`, `devices/`, `keymaps/`, `handshakes/`, `state.json`. |
| `-v`, `--verbose` | off | Verbose (debug) logging. |
| `--version` | | Print the version. |

## Commands at a glance

| Group | Commands |
|-------|----------|
| Run | `serve`, `daemon`, `web`, `link` |
| Inspect | `list`, `keyboards`, `sdl-list` |
| Bring up a new device | `autolayout`, `calibrate` |
| Hide the original gamepad | `setup-hide`, `udev-rules`, `unhide`, `hidhide` (Windows) |
| Setup | `install-system`, `install-service` |
| Update | `update` |
| Check | `check` |

Device paths are `/dev/hidrawN` (Linux). Find them with `gamepad-remapd list`.

The diagnostic tools (`monitor`, `testpage`, `handshake_probe`, `sniff`, `rumble_test`, `sdl_rumble`, `bench`) are not commands of the installed program: they are scripts in the `tools/` folder of the repository, see [Diagnostic tools](tools.md).

## Run

### `serve`

Daemon plus Web UI (the Web UI runs in a separate process).

| Option | Default | Meaning |
|--------|---------|---------|
| `--port PORT` | `web_port` from `daemon.json` (8765) | Web UI port. |
| `--no-web` | off | Do not start the Web UI even if `web_enabled` is true. |
| `--privileged` | off | Linux: restart with `CAP_FOWNER` through `sudo` + `setpriv`, so the daemon can close the original `hidraw` nodes to other programs (see `setup-hide` for a permanent setup). Needs `sudo` and `setpriv` (util-linux). |

On Linux `serve` first checks two things (skipped when `GAMEPAD_REMAPD_NO_REEXEC` is set):

* If the daemon already runs as the `gamepad-remapd` systemd service, it does not start a second one: it prints how to
  reach the Web UI and the log, and exits.
* If the original `hidraw` nodes are closed by the legacy group rule (`71-…hide-hidraw`, see `udev-rules
  --hidraw-group`), it restarts itself through `sudo` with that group.

```sh
gamepad-remapd serve
gamepad-remapd serve --privileged --port 9000
```

### `daemon`

Daemon only (no Web UI). It listens on the control endpoint (`control_endpoint`, by default a UNIX socket in
`$XDG_RUNTIME_DIR`). No options. Stop it with Ctrl-C.

### `web`

Web UI only; connects to an already running daemon.

| Option | Default | Meaning |
|--------|---------|---------|
| `--port PORT` | `web_port` | Web UI port. |

## Inspect

### `list`
Shows the HID devices and the layout matched to each. No options.

### `keyboards`
Lists keyboards usable as a gamepad (the values for `keyboard.device` in `daemon.json`). No options.

### `sdl-list`
Shows what SDL3 sees (a check that hiding works). Needs the SDL3 library. No options.

## Bring up a new device

See [Calibration](calibration.md) for the workflow.

### `autolayout [PATH]`
Builds a layout from the device HID report descriptor.

| Option | Default | Meaning |
|--------|---------|---------|
| `PATH` | | `/dev/hidrawN` (or use `--descriptor-file`). |
| `--descriptor-file FILE` | | File with the descriptor (binary or hex text). |
| `--vid HEX`, `--pid HEX` | | VID/PID when reading from a file. |
| `--fields` | off | Only print the table of descriptor fields. |
| `--save` | off | Save into `devices/` as a regular layout. |

### `calibrate PATH`
Calibration wizard: learns the buttons and axes of any hidraw gamepad.

| Option | Default | Meaning |
|--------|---------|---------|
| `--broad` | off | If the device is silent, also try handshakes of other vendors (SDL library). |
| `--paddles` | off | Add the ML/MR steps (side/back paddles). |
| `--save` | off | Save as `devices/calibrated_VID_PID[_ifN].json`. |

## Hide the original gamepad

### `setup-hide`
Linux: automatic setup of hiding the original (group + udev rules + optional service), through `sudo`.

| Option | Meaning |
|--------|---------|
| `--hide VID:PID` | What to hide (hex; may be repeated). |
| `--auto` | Hide all connected gamepads that have a layout. |
| `--service` | Install a systemd service: the daemon starts as your user with `CAP_FOWNER`. |
| `--dry-run` | Only show what would be done. |
| `--uninstall` | Remove the rules and the service. |

```sh
gamepad-remapd setup-hide --auto --service
gamepad-remapd setup-hide --uninstall
```

### `udev-rules`
Prints udev rules for the known layouts (redirect into `/etc/udev/rules.d/`).

| Option | Meaning |
|--------|---------|
| `--vid-pid VID[:PID]` | Additional device (hex; may be repeated). |
| `--hide VID:PID` | Print rules that hide the original from programs (SDL/Chrome/Steam see only the virtual one; may be repeated). |
| `--hidraw-group GROUP` | With `--hide`: close `/dev/hidrawN` to everyone except GROUP (the daemon is started with this group, no root). The file is `71-…`, not `69-…`. |

```sh
gamepad-remapd udev-rules | sudo tee /etc/udev/rules.d/70-gamepad-remapd.rules
```

### `link`
Prints the Web UI sign-in link (`http://127.0.0.1:8765/?token=...`); creates `web.token` if it does not exist. Without `web_auth` it prints the plain address.

### `unhide`
Linux: restores permissions on the original nodes after a daemon crash. No options.

### `hidhide --vid-pid VID:PID`
Windows: HidHide commands that hide the original gamepad from games.

| Option | Meaning |
|--------|---------|
| `--vid-pid VID:PID` | Required, hex, e.g. `054c:09cc`. |
| `--run` | Run the commands (administrator) instead of only printing them. |

## System setup (Linux)

### `install-system [--user NAME] [--check] [--uninstall]`
Device access for your user: udev rules (hidraw, uinput, direct-USB XInput pads), loading of `uinput`, real-time limits, the group `input`. Asks for `sudo` itself.
`--check` only compares the installed files with the ones shipped in this version (no root; exit code 1 and a list if they are missing or outdated).
Run it again after an update that changed the rules (`update` tells you).

### `install-service [--no-start] [--uninstall]`
The systemd user service that starts the daemon at login; restarts it if it is already running.

## Update

### `update [--check] [--canary | --stable]`
Installs the newest release into the environment the program runs from (the one made by `install.sh`) and restarts the running user service.
The channel is taken from the installed version (`…devN` = canary); `--canary` / `--stable` switch it. `--check` only says whether a newer
version exists. The config (profiles, devices) is never touched. If pip fails the installed version stays as it was. The hiding system service
(if you set it up) keeps running the old version until `sudo systemctl restart gamepad-remapd`. A copy that is not in a private environment
(`pip install -e .` for development) is not updated this way.

## Pad without a driver

### `usb-reattach`
Linux. Gives XInput pads that lost their kernel driver back to `xpad`: after the daemon died while it held the pad in direct-USB mode
(`xinput_backend: usb`) the pad has no event node until it is replugged. Harmless when nothing is wrong.

## Logs

### `logs [-n N] [--no-follow]`
Shows the log of the daemon wherever it runs as a service: the system (hiding) service if it is installed, otherwise the user service
(`journalctl [--user] -u gamepad-remapd -f`). A daemon started by hand with `serve` logs to its own terminal.

## Check

### `check PROFILE`
Validates a JSON profile file; with `--layout ID` it is also compiled against that layout. See [Profiles](profiles.md).

## Environment variables

| Variable | Effect |
|----------|--------|
| `GAMEPAD_REMAPD_HOME` | Configuration directory. |
| `GAMEPAD_REMAPD_NO_REEXEC` | Disable the automatic re-execution in `serve`. |
| `GAMEPAD_REMAPD_GROUP` | Name of the group used for the `hidraw` hiding rules (default `gamepad-remapd`). |
| `SUDO_USER` | The real user when running through `sudo` (`serve`, `setup-hide`). |


## Completion

Tab completion for commands, options and fixed values (`update --<Tab>` → `--check --canary --stable`):

```sh
gamepad-remapd completion --install          # detects your shell (fish, bash, zsh; PowerShell prints a profile line)
gamepad-remapd completion fish               # or print the script for a given shell: bash | zsh | fish | powershell
```

| Shell | Installed to | Notes |
| --- | --- | --- |
| fish | `~/.config/fish/completions/gamepad-remapd.fish` | active in new sessions |
| bash | `~/.local/share/bash-completion/completions/gamepad-remapd` | needs the `bash-completion` package (Fedora: installed by default) |
| zsh | `~/.local/share/zsh/site-functions/_gamepad-remapd` | `fpath+=(~/.local/share/zsh/site-functions)` before `compinit` in `~/.zshrc` |
| PowerShell | not written | `gamepad-remapd completion powershell \| Out-String \| Invoke-Expression` in `$PROFILE` |

`install.sh` does this for you and `gamepad-remapd update` refreshes an installed script (new commands appear in it). In the portable mode
use the same command through `run.sh`/`run.bat`, but the shell looks for the program by the name `gamepad-remapd`, so add that name to PATH or define an alias.
