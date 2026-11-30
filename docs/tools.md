# Diagnostic tools
These scripts live in the `tools/` folder of the repository. They are **not** part of the installed program or of a release: use them
when you bring up a new gamepad or look for a problem. Run them from a clone, in the environment where the program is installed
(`pip install -e .`, see [Development](development.md)):

```sh
python tools/<name>.py [--config FILE] [--config-dir DIR] [-v] <arguments>
```

The global options are the same as for `gamepad-remapd` (see [CLI](cli.md)). Device paths are `/dev/hidrawN`; find them with `gamepad-remapd list`.
Commands that stay in the program (`list`, `autolayout`, `calibrate`, `sdl-list`, `hidhide`, `setup-hide`, `udev-rules`, `check`) are in [CLI](cli.md).

| Script | Purpose |
|--------|---------|
| `monitor.py PATH` | live view of what the layout recognizes |
| `testpage.py [PATH]` | a browser page with buttons, axes and raw bytes, without the daemon |
| `handshake_probe.py PATH` | search for the handshake of a silent interface |
| `sniff.py [PATH]` | hex inspector for hidden buttons |
| `rumble_test.py PATH` | manual rumble check |
| `sdl_rumble.py` | reference rumble through SDL3 |
| `bench.py` | software latency of the Pipeline |

### `monitor.py PATH`
Live monitor: which buttons and axes the layout recognizes.

| Option | Default | Meaning |
|--------|---------|---------|
| `PATH` | required | `/dev/hidrawN`. |
| `--layout ID` | matched by VID/PID, then built automatically | Layout id. |
| `--seconds N` | 0 | Duration; 0 = until Ctrl-C. |
| `--raw` | off | Print every raw report as hex (handshake diagnostics). |

### `testpage.py [PATH]`
A web page to check buttons and axes in the browser, without the daemon.

| Option | Default | Meaning |
|--------|---------|---------|
| `PATH` | optional | `/dev/hidrawN`; can be chosen on the page. |
| `--layout ID` | by VID/PID, then auto | Layout id. |
| `--port PORT` | 8766 | Port. |
| `--no-browser` | off | Do not open the browser. |

### `handshake_probe.py PATH`
Automatic handshake search for a silent interface (a receiver that sends nothing until it is "woken").

| Option | Default | Meaning |
|--------|---------|---------|
| `--broad` | off | Also try other vendors' handshakes. |
| `--no-user` | off | Autonomous phase only (do not ask to press buttons). |
| `--save` | off | Save the result as `devices/learned_VID_PID_ifN.json`. |
| `--auto-seconds S` | 1.2 | Time to wait for each candidate in the autonomous phase. |
| `--user-seconds S` | 2.5 | Time per candidate in the phase where you press buttons. |

### `sniff.py [PATH]`
Hex inspector of reports, for finding hidden buttons.

| Option | Default | Meaning |
|--------|---------|---------|
| `--layout ID` | | Layout id (for the handshake and report id). |
| `--learn NAMES` | | Comma-separated button names to learn, e.g. `M1,M2,M3,M4`. |
| `--seconds N` | 0 | Duration; 0 = until Ctrl-C. |
| `--numbered` | off | The first byte of the report is the Report ID. |

### `rumble_test.py PATH`
Manual rumble check: the layout template, your own, or a command sweep.

| Option | Default | Meaning |
|--------|---------|---------|
| `--template TXT` | | e.g. `"05 0f {strong} {weak}"`. |
| `--pad-to N` | | Pad the report with zeros to N bytes. |
| `--sweep ID:FROM-TO` | | Sweep the second byte, e.g. `0x05:0x00-0x20`. |
| `--crc32-at N` | | DS4 over Bluetooth: put the CRC-32 (seed A2) into bytes N..N+3, e.g. `74`. |
| `--hold S` | 1.0 | Seconds per motor. |

### `sdl_rumble.py`
Rumble through SDL3 (reference). `--trace` runs it under `strace` and prints the hex of what SDL writes to `hidraw`.

### `bench.py`
Measures the software latency of the Pipeline.

| Option | Default | Meaning |
|--------|---------|---------|
| `--reports N` | 200000 | Number of reports. |
| `--profile NAME` | `precision_aim` | Profile. |
| `--layout ID` | `sony_ds4_usb` | Layout. |
