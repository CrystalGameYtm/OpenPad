# Release checklist (merge to `main` + a `v*` release)

Versions: `MAJOR.MINOR.PATCH`, the tag is `v` + the version. MAJOR = a global update, MINOR = a bigger update, PATCH = a small update or a bug fix
(`1.0.0` -> `1.0.1` is a hotfix, `1.1.0` a bigger step, `2.0.0` a global one). Do not put letters after the number (`1.0a`): pip reads them as
pre-releases. The development builds on `canary` use `.devN` (`1.1.0.dev0`).

Tick everything before merging `canary` into `main` and tagging. Items marked (Linux) / (Windows) need that system.

## 1. Code and CI
- [ ] CI (`tests`, 3.11/3.12/3.13 and the `css` job) is green on the last commit of `canary`
- [ ] The last `canary` workflow run is green and the canary release has the wheel **and** `install.sh`
- [ ] `git status` is clean; the built `src/gamepad_remapd/web/static/app.css` is not committed (it is in `.gitignore`)
- [ ] No leftovers: `packaging/`, `*.patch`, `app.js`, old tool scripts in the package (see `docs/development.md`)

## 2. Version and notes
- [ ] `version` in `pyproject.toml` is the release version (for example `1.0.0`; no `.dev`)
- [ ] `CHANGELOG.md`: the `Unreleased` heading became `## 1.0.0 - YYYY-MM-DD`, a new empty `Unreleased` is on top
- [ ] README and `docs/` describe what the release really does (no promises for untested systems)

## 3. Clean install from the canary (Linux)
- [ ] `bash install.sh --uninstall` (or a fresh user / VM), then `curl -fsSL .../releases/download/canary/install.sh | bash -s -- --canary`
- [ ] No traceback; `gamepad-remapd --version` works in a **new** fish terminal (PATH was added)
- [ ] `systemctl --user status gamepad-remapd` is active; the Web UI opens on `http://127.0.0.1:8765`
- [ ] The page has styles (the built `app.css` is in the wheel) and no errors in the browser console (CSP)

## 4. Function on hardware (Linux)
- [ ] The gamepad is found, buttons / sticks / triggers react on the diagram
- [ ] Remapping works in a game or in the test page (`tools/testpage_web/`)
- [ ] "Set up hiding": the polkit dialog appears, the service restarts, the badge says "original hidden"
- [ ] An emulator (Ryujinx / SDL) shows only the virtual gamepad
- [ ] Profiles: save, save as, apply, switch; the language picker works
- [ ] "Remove hiding setup" (System tab) gives the original device back (`xpad` rebinds; an emulator may need a restart)
- [ ] `gamepad-remapd install-service --uninstall` and `install-system --uninstall` leave nothing behind

## 5. Windows (or say it is experimental)
- [ ] ViGEm path on real hardware, or the README marks Windows as experimental
- [ ] `docs/windows.md` matches what was tested

## 6. Merge and tag
- [ ] Merge `canary` into `main` (a pull request, the CI of the PR is green)
- [ ] On `main`: `git tag v1.0.0 && git push origin v1.0.0`
- [ ] The `release` workflow is green: tag = version in `pyproject.toml`, tests, CSS, wheel + sdist + `install.sh` attached
- [ ] The release page has the notes (generated) and the files

## 7. After the release
- [ ] `curl -fsSL https://github.com/CrystalGameYtm/OpenPad/releases/latest/download/install.sh | bash` installs the stable version (the README command without `--canary`)
- [ ] `gamepad-remapd --version` shows `1.0.0`
- [ ] The next `pyproject.toml` version on `canary` is bumped (for example `1.1.0.dev0`) so canary builds do not look like the release
