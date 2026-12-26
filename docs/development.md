# Development

## Set-up

Python 3.11 or newer. The core has no runtime dependencies; extras:

| Extra | Adds |
|-------|------|
| `web` | `aiohttp` (the Web UI) |
| `hidapi` | `hidapi` (Windows, or a fallback backend on Linux) |
| `windows` | `aiohttp`, `hidapi`, `vgamepad` |
| `speed` | `uvloop` (not on Windows) |
| `dev` | `pytest` (the suite itself is written with `unittest`) |

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -e ".[web]"
python3 -m gamepad_remapd --help          # or: gamepad-remapd --help
```

To keep experiments away from your own configuration, point the daemon at a scratch directory:

```sh
GAMEPAD_REMAPD_HOME=/tmp/gpr-dev python3 -m gamepad_remapd serve --no-web
```

For development install the clone into a virtual environment (`python3 -m venv .venv && .venv/bin/pip install -e ".[web]"`) and use the `gamepad-remapd` command from it.

On Linux, real hardware needs access to `/dev/hidraw*` and `/dev/uinput`: run `gamepad-remapd install-system` (asks for sudo) (udev rules, the `uinput` module, the `input` group, real-time limits), then log out and in. `gamepad-remapd udev-rules` and `setup-hide` generate rules for your own devices.

## Tests

The suite uses `unittest` and needs no hardware, no `/dev/uinput` and no `aiohttp`: devices, output and time are faked (`tests/fakes.py`).

```sh
python3 -W error::ResourceWarning -m unittest discover -s tests -t .
```

This is exactly what CI runs on Python 3.11, 3.12 and 3.13 (`.github/workflows/ci.yml`). `-W error::ResourceWarning` turns an unclosed file or socket into a failure.

Real device captures used as fixtures live in `tests/data/`. When you add a layout, add a test that feeds it a few recorded reports and checks buttons, the hat, axes and (if present) gyro scaling. `tests/calib_sim.py` simulates a device for the calibration wizard.

## Continuous integration

| Workflow | When | What |
|----------|------|------|
| `ci.yml` | every push and pull request | tests on Python 3.11 – 3.13 |
| `canary.yml` | push to `main` | tests, then a rolling `canary` pre-release with a wheel/sdist versioned `X.Y.Z.devN+gSHA` |

## Adding support for a device

1. `gamepad-remapd list`, then see what the daemon does by itself (`autolayout PATH` shows the layout it would build).
2. If the interface is silent, find the handshake (`tools/handshake_probe.py`; for rumble, `tools/sdl_rumble.py --trace` shows what SDL writes to the device); add a candidate to `handshakes/library.json` and put the winning steps into the layout's `handshake`.
3. Write the layout in `<config>/devices/` first (it overrides built-ins), check it with `tools/testpage.py` and `tools/sniff.py`, then copy it to `src/gamepad_remapd/layouts/`. Format: [layouts](layouts.md). The wizard (`calibrate`) can produce a first version; see [calibration](calibration.md).
4. For rumble, try a template with `tools/rumble_test.py` before adding `rumble` to the layout.
5. Check the whole path in a game or with `sdl-list`: the virtual gamepad should appear and the original should be hidden.


## Translations

* Web UI texts: `src/gamepad_remapd/web/static/locales/<code>.json`, a flat `{"key": "text"}` object (copy `en.json`).
* Texts produced by Python (CLI, logs, API errors, warnings): the source string in the code is English, passed through `tr("English text {0}", arg)`; `src/gamepad_remapd/messages/<code>.json` maps the English text to the translation and keeps the same `{0}` / `%s` placeholders. `messages/en.json` maps every message to itself and is the template for a new language. A missing entry falls back to English.
* New user-visible text in Python should always go through `tr(...)`; code comments and docstrings are English.
* `tests/test_i18n.py` and `tests/test_locales.py` check the catalogs, so run them after changing texts.

## Conventions for the hot path

The hot path (`logic/pipeline.py`, `logic/layout.py` parser, the compiled profile structures, `output/`) runs once per report on a dedicated thread. When changing it:

* No I/O, logging, JSON or locks per report; allocate as little as possible.
* Move work to profile compilation (`compile_profile`) and leave only reads of precomputed tables on the hot path.
* Hand state to the asyncio thread through atomic reference assignment or reads of plain attributes, and keep UI snapshots throttled (`ui_hz`).
* Measure with `python tools/bench.py` before and after.

Other rules the code relies on:

* All writes to `state.json`, profiles and layouts go through an atomic write (temporary file + `os.replace`); `control.token` is created with mode 0600.
* Profile names are validated with `PROFILE_NAME_RE` before they become file names (no path traversal).
* The Web server must keep the `Host` and `Origin` checks and the token check (`web/security.py`, `auth` in `web/app.py`) on every route, including `/ws`.
* The privileged daemon must never act on a path that it read from a file in a user-writable directory without a whitelist (see `restore_stale`), and a runtime directory in a shared place must be created with `ensure_private_dir`.
* A broken user file is logged and skipped; it must never stop the daemon.
* Keyboard grabbing (`EVIOCGRAB`) must always be released on close, on toggle and on exit.

## Translations

The Web UI texts live in `src/gamepad_remapd/web/static/locales/<code>.json` (built-in: `en`, `uk`). The language is chosen in this
order: the picker in the header (remembered by the browser) → `"language"` in `daemon.json` → the browser's languages → English.
To add or tweak a language, put `<config>/locales/<code>.json` next to your other config files: a flat `{"key": "text"}` object
(copy `en.json` as a template; `"_name"` is the name shown in the picker; `{name}` placeholders are filled in by the UI;
`**text**` makes bold text). Keys you omit fall back to English.

Messages produced by the daemon itself (CLI output and `--help`, log lines, API errors, protocol descriptions, warnings,
calibration prompts, generated udev/systemd text) are translated separately, gettext-style: the source text in the code is English and
`src/gamepad_remapd/messages/<code>.json` maps `"English text"` → `"translation"` (built-in: `uk`; `en.json` maps every message to
itself and is the template for a new language). The language is daemon-wide (`"language"` in `daemon.json`; the header picker changes
only the web page). A missing message is shown in English. User overrides go to `<config>/messages/<code>.json` (same format; keep the
`{0}` / `%s` placeholders). Layout and profile `name` / `description` fields are plain data and stay in English.

## D-pad mode and output protocol

* `"dpad_mode": "buttons"` in `daemon.json` sends the D-pad as `BTN_DPAD_*` instead of a hat (`ABS_HAT0X/Y`). Some Linux games do not
  understand the hat, but SDL/Steam expect a hat for Xbox 360, so check it in the specific game.
* "Protocol" tab → "Output protocol" (per model; on Windows only Xbox 360 through ViGEm): **XInput emulation** is recommended (works in
  SDL games and emulators); **native DS4 / DInput** is experimental, because SDL has no mapping for a virtual device and hands a Sony
  VID:PID to its own HIDAPI driver, so most games do not recognize it.

## Diagnostic tools

The scripts in `tools/` (`monitor`, `testpage`, `handshake_probe`, `sniff`, `rumble_test`, `sdl_rumble`, `bench`) are development helpers, not part of the release; see [Diagnostic tools](tools.md). They need the package to be installed (`pip install -e .`).

## Web UI structure

`src/gamepad_remapd/web/static/`: `index.html`, `app.css`, `i18n.js` (a classic script: `I18N` and `tx()`), `locales/*.json`, and the
application as plain ES modules in `js/` (no bundler, no dependencies; the CSP allows only `'self'` scripts):

| Module | Content |
|---|---|
| `main.js` | entry point (loaded as `type="module"` after `i18n.js`) |
| `dom.js`, `state.js`, `api.js` | `h()` / `$`, the shared state `S` and constants, REST calls / toast / error guard |
| `data.js` | loading devices and profiles, the debounced profile patch queue, WebSocket events |
| `header.js`, `tabs.js`, `widgets.js` | header and badges, tab bar and routing, slider / checkbox / curve editor |
| `profile-bar.js`, `download.js` | the profile bar with apply/save, saving a text as a file |
| `macro-text.js` | the text form of a macro (`tap A 50`) and back |
| `stats.js`, `sniffer.js` | the two views of the Diagnostics tab |
| `tab-*.js` | one module per tab (device, buttons, macros, sticks, triggers, gyro, profiles, diag, system) |
| `diagram.js` | the live gamepad canvas: drawing, clicks, selection ring |

Modules import each other only for functions that are called later, so the circular imports (`data` ↔ `tabs` ↔ `tab-*`) are safe. Device data is
never put into `innerHTML`.

`cd frontend && npm run check` runs Prettier, the TypeScript check of the JSDoc types (`frontend/types.d.ts`) and ESLint over these files;
`npm run format` rewrites them.

## Stylesheet (Tailwind CSS)

`src/gamepad_remapd/web/static/app.css` is **generated** from `frontend/css/*.css` with Tailwind CSS v4 (the sources are split into
tokens, base, layout, components and responsive files; see the header of `frontend/css/app.css`). The Python package never needs Node:
only the built file is shipped. The built file is **not** in git (it is in `.gitignore`): the canary / release workflows build it before the wheel, and after a fresh clone you build it once yourself (below) — without it the page opens unstyled.

```sh
cd frontend
npm install
npm run build:css     # run once after cloning; writes ../src/gamepad_remapd/web/static/app.css (minified)
npm run watch:css     # rebuild on every change while you work on the UI
```

Tailwind's reset (preflight) is not imported, so the page keeps the browser defaults it was designed with; colors come from the CSS variables in
`tokens.css` (the canvas diagram reads the same variables) and are available as utilities (`bg-surface`, `text-muted`, `border-line`, `text-ok`, ...)
for new markup once listed in the `@source inline(...)` line of `frontend/css/app.css` (automatic scanning is off: it turned plain words such as `inline`/`grow` into utilities that overrode component classes). The CSP allows no inline styles, so utilities and component classes are the only way to style (never a `style=""` attribute).
