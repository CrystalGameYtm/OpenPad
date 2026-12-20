#!/usr/bin/env bash
# Installer for Linux. It installs a RELEASE of the program (no git clone needed):
#   bash install.sh              the latest stable release
#   bash install.sh --canary     the rolling pre-release build of the main branch (for testing)
#   bash install.sh --wheel F    a wheel file you already downloaded (offline / own build)
# What it does: a private Python environment in ~/.local/share/gamepad-remapd, the command ~/.local/bin/gamepad-remapd,
# device access (udev/uinput/group; asks for your sudo password once) and a systemd user service that starts at login.
# Other options: --no-service (no autostart)   --no-system (skip the sudo step)   --uninstall (remove all; your config is kept)
set -euo pipefail

REPO="CrystalGameYtm/OpenPad"
VENV="${XDG_DATA_HOME:-$HOME/.local/share}/gamepad-remapd/venv"
BIN="$HOME/.local/bin"
CHANNEL=stable; WHEEL=""; SERVICE=1; SYSTEM=1; UNINSTALL=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --canary) CHANNEL=canary ;;
    --wheel) shift; WHEEL="${1:-}"; [[ -n "$WHEEL" ]] || { echo "--wheel needs a file" >&2; exit 2; } ;;
    --no-service) SERVICE=0 ;;
    --no-system) SYSTEM=0 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
[[ $EUID -ne 0 ]] || fail "Run this as your normal user, not as root (it asks for sudo itself when needed)."
[[ "$(uname -s)" == "Linux" ]] || fail "This installer is for Linux. For Windows see the release notes (packaging/windows/README.md)."

if [[ $UNINSTALL -eq 1 ]]; then
  say "Removing"
  if [[ -x "$VENV/bin/gamepad-remapd" ]]; then
    "$VENV/bin/gamepad-remapd" install-service --uninstall || true
    "$VENV/bin/gamepad-remapd" install-system --uninstall || true
  fi
  rm -f "$BIN/gamepad-remapd"; rm -rf "$(dirname "$VENV")"
  echo "Removed. Your profiles and settings in ~/.config/gamepad-remapd were left in place."
  exit 0
fi

say "Looking for Python 3.11 or newer"
PY=""
for c in python3.13 python3.12 python3.11 python3; do
  if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2>/dev/null; then PY="$c"; break; fi
done
[[ -n "$PY" ]] || fail "Python 3.11 or newer was not found. Install it first:
  Fedora:        sudo dnf install python3
  Ubuntu/Debian: sudo apt install python3 python3-venv
  Arch:          sudo pacman -S python"
echo "Using $($PY --version) ($(command -v "$PY"))"
"$PY" -c 'import venv, ensurepip' 2>/dev/null || fail "The Python venv module is missing. On Ubuntu/Debian: sudo apt install python3-venv"

# 1. Which release file
if [[ -z "$WHEEL" ]]; then
  say "Finding the $CHANNEL release"
  command -v curl >/dev/null || fail "curl is required (Fedora: sudo dnf install curl; Ubuntu: sudo apt install curl)."
  if [[ "$CHANNEL" == canary ]]; then API="https://api.github.com/repos/$REPO/releases/tags/canary"; else API="https://api.github.com/repos/$REPO/releases/latest"; fi
  JSON="$(curl -fsSL -H 'Accept: application/vnd.github+json' "$API" 2>/dev/null)" || \
    fail "Could not get the $CHANNEL release from GitHub. $([[ "$CHANNEL" == stable ]] && echo 'There may be no stable release yet: try  bash install.sh --canary')"
  WHEEL_URL="$(printf '%s' "$JSON" | "$PY" -c 'import json,sys
for a in json.load(sys.stdin).get("assets", []):
    if a["name"].endswith(".whl"):
        print(a["name"] + "\t" + a["browser_download_url"]); break')"
  [[ -n "$WHEEL_URL" ]] || fail "The release has no wheel file."
  WHEEL_NAME="${WHEEL_URL%%$'\t'*}"; WHEEL_URL="${WHEEL_URL#*$'\t'}"   # decoded file name (it may contain "+") and its URL
  echo "$WHEEL_URL"
  TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
  WHEEL="$TMP/$WHEEL_NAME"
  curl -fsSL -o "$WHEEL" "$WHEEL_URL" || fail "Download failed."
fi
[[ -f "$WHEEL" ]] || fail "File not found: $WHEEL"
WHEEL="$(cd "$(dirname "$WHEEL")" && pwd)/$(basename "$WHEEL")"
# a proper file:// URL: "+" and other special characters in the file name must be percent-encoded
WHEEL_URI="$("$PY" -c 'import pathlib, sys; print(pathlib.Path(sys.argv[1]).as_uri())' "$WHEEL")"

# 2. Private environment + the program
say "Installing the program into $VENV"
"$PY" -m venv "$VENV"
"$VENV/bin/python" -m pip install --quiet --upgrade pip
if ! "$VENV/bin/python" -m pip install --quiet "gamepad_remapd[web,speed] @ $WHEEL_URI" 2>/dev/null; then
  "$VENV/bin/python" -m pip install --quiet "gamepad_remapd[web] @ $WHEEL_URI" \
    || fail "pip could not install the program (the pip message is above). Check your internet connection and run the installer again."
  echo "(the optional speed-up package could not be installed, continuing without it)"
fi
mkdir -p "$BIN"
ln -sf "$VENV/bin/gamepad-remapd" "$BIN/gamepad-remapd"

# make `gamepad-remapd` available in new terminals (fish does not have ~/.local/bin in PATH by default)
case ":$PATH:" in *":$BIN:"*) ;; *)
  if command -v fish >/dev/null; then fish -c "fish_add_path -U $BIN" 2>/dev/null && echo "Added $BIN to the PATH of fish (open a new terminal)."; fi
  PATH_NOTE="yes" ;;
esac

# 3. Device access (root once)
if [[ $SYSTEM -eq 1 ]]; then
  say "Setting up device access (udev rules, uinput, group 'input') — your sudo password may be asked"
  command -v sudo >/dev/null || fail "sudo was not found. As root run:  $BIN/gamepad-remapd install-system --user $USER   then re-run with --no-system."
  "$BIN/gamepad-remapd" install-system --user "$USER" || fail "The device access setup failed (see above)."
fi

# 4. Autostart
if [[ $SERVICE -eq 1 ]]; then
  if command -v systemctl >/dev/null; then
    say "Setting up autostart (systemd user service)"
    "$BIN/gamepad-remapd" install-service || echo "Autostart could not be set up; start by hand: $BIN/gamepad-remapd serve"
  else
    echo "systemd was not found: start by hand with  $BIN/gamepad-remapd serve"
  fi
fi

# 5. Tab completion for the shell you use (best effort, no sudo)
"$BIN/gamepad-remapd" completion --install >/dev/null 2>&1 || true

say "Done"
cat <<MSG
1. Plug the gamepad in and check:   $BIN/gamepad-remapd list
2. Open the Web UI (the link signs you in once):
   $("$BIN/gamepad-remapd" link 2>/dev/null || echo "$BIN/gamepad-remapd link")
3. Log out and back in once to apply the group 'input' and the real-time limits (optional; the desktop user normally has access at once).
${PATH_NOTE:+Until you open a new terminal, use the full path: $BIN/gamepad-remapd
}No autostart? Start by hand:       $BIN/gamepad-remapd serve
Problems: https://github.com/$REPO/blob/main/docs/troubleshooting.md
MSG
