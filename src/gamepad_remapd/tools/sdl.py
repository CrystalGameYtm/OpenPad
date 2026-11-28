"""Loading libSDL3 through ctypes (shared by `sdl-list` and the sdl_rumble diagnostic tool)."""
from __future__ import annotations

import ctypes
import ctypes.util

SDL_INIT_JOYSTICK = 0x200
SDL_INIT_GAMEPAD = 0x2000

def load_sdl():
    for n in ("libSDL3.so.0", ctypes.util.find_library("SDL3") or ""):
        if n:
            try:
                return ctypes.CDLL(n)
            except OSError:
                pass
    return None
