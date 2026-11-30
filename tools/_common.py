"""Shared start-up for the diagnostic scripts in this folder.

They are NOT part of the installed program: run them from a clone of the repository, in the environment where the program
is installed (``pip install -e .``), for example ``python tools/sniff.py /dev/hidraw3``.
"""
from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path
from typing import Callable, List, Optional

from gamepad_remapd import __version__
from gamepad_remapd.config import ConfigError, DaemonConfig, init_language, load_config
from gamepad_remapd.i18n import tr


def parser(description: str) -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=description)
    p.add_argument("--version", action="version", version=__version__)
    p.add_argument("--config", type=Path, help=tr('path to daemon.json'))
    p.add_argument("--config-dir", type=Path, help=tr('configuration directory (profiles, layouts)'))
    p.add_argument("-v", "--verbose", action="store_true")
    return p


def config(args) -> DaemonConfig:
    return load_config(args.config, args.config_dir)


def start(argv: Optional[List[str]], build: Callable[[], argparse.ArgumentParser]):
    """The language is chosen before the parser is built (help texts are translated), then logging is set up."""
    pre = argparse.ArgumentParser(add_help=False)
    pre.add_argument("--config", type=Path)
    pre.add_argument("--config-dir", type=Path)
    known, _ = pre.parse_known_args(argv)
    init_language(known.config, known.config_dir)
    args = build().parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    return args


def guarded(fn: Callable[[], int]) -> int:
    try:
        return fn()
    except ConfigError as e:
        print(tr('configuration: {0}', e), file=sys.stderr)
        return 1
    except PermissionError as e:
        print(tr('no permission: {0}\nCheck the udev rules: gamepad-remapd udev-rules', e), file=sys.stderr)
        return 1


def layouts_for(cfg: DaemonConfig):
    from gamepad_remapd.daemon import load_layouts_safe
    return load_layouts_safe(cfg.layout_dirs())


def handshake_library(cfg: DaemonConfig):
    """-> the library or None (the error is printed)."""
    from gamepad_remapd.logic.handshake_lib import BUILTIN_LIBRARY, HandshakeLibError, load_library
    try:
        return load_library(BUILTIN_LIBRARY, cfg.config_dir / "handshakes")
    except HandshakeLibError as e:
        print(tr('handshake library: {0}', e), file=sys.stderr)
        return None
