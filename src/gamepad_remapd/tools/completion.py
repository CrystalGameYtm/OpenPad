"""Shell completion for ``gamepad-remapd``: bash, zsh, fish and PowerShell.

The scripts are GENERATED from the argparse parser of the program (sub-commands, options, fixed choices), so a new command or option
is completed after ``gamepad-remapd completion --install`` is run again (``update`` does it for you when it was installed).
``completion SHELL`` prints the script; ``completion --install`` puts it where the shell looks for it.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Dict, List, Optional

SHELLS = ("bash", "zsh", "fish", "powershell")


@dataclass
class Opt:
    flags: List[str]
    help: str = ""
    takes_value: bool = False
    choices: List[str] = field(default_factory=list)
    path: bool = False


@dataclass
class Cmd:
    name: str = ""
    help: str = ""
    opts: List[Opt] = field(default_factory=list)
    subs: Dict[str, "Cmd"] = field(default_factory=dict)
    choices: List[str] = field(default_factory=list)      # fixed values of positionals
    path: bool = False                                    # a positional that is a file
    positional: bool = False                              # has a free-form positional (a file name, a device path)


def _clean(text: Optional[str]) -> str:
    t = (text or "").strip().splitlines()
    return re.sub(r"\s+", " ", t[0]).strip() if t else ""


def describe(parser: argparse.ArgumentParser, name: str = "", help_text: str = "") -> Cmd:
    cmd = Cmd(name=name, help=_clean(help_text))
    for a in parser._actions:
        if isinstance(a, argparse._SubParsersAction):
            helps = {ca.dest: ca.help for ca in a._choices_actions}
            for n, sp in a.choices.items():
                cmd.subs[n] = describe(sp, n, helps.get(n) or "")
        elif a.option_strings:
            if a.help == argparse.SUPPRESS or "-h" in a.option_strings:
                continue
            takes = a.nargs != 0
            cmd.opts.append(Opt(list(a.option_strings), _clean(a.help), takes, [str(c) for c in (a.choices or [])],
                                takes and a.type is Path))
        else:                                              # a positional argument
            cmd.choices += [str(c) for c in (a.choices or [])]
            cmd.positional = cmd.positional or not a.choices
            cmd.path = cmd.path or a.type is Path
    return cmd


def _q(s: str) -> str:                                      # single-quote for sh / fish / powershell
    return "'" + s.replace("'", "'\\''") + "'"


def _ps(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def _words(cmd: Cmd) -> List[str]:
    out: List[str] = []
    for o in cmd.opts:
        out += o.flags
    return out


# ------------------------------------------------------------------ fish
def fish(root: Cmd, prog: str = "gamepad-remapd") -> str:
    L = [f"# fish completion for {prog} (generated: {prog} completion fish)", f"complete -c {prog} -f"]

    def opts(cmd: Cmd, cond: str) -> None:
        for o in cmd.opts:
            parts = [f"complete -c {prog}", f"-n {_q(cond)}"] if cond else [f"complete -c {prog}"]
            for f in o.flags:
                parts.append(f"-l {f[2:]}" if f.startswith("--") else f"-s {f[1:]}")
            if o.takes_value:
                parts.append("-r" if not o.choices else f"-ra {_q(' '.join(o.choices))}")
                if o.path:
                    parts.append("-F")
            if o.help:
                parts.append(f"-d {_q(o.help)}")
            L.append(" ".join(parts))

    opts(root, "")
    names = " ".join(root.subs)
    for n, c in root.subs.items():
        L.append(f"complete -c {prog} -n '__fish_use_subcommand' -a {n} -d {_q(c.help)}")
    for n, c in root.subs.items():
        cond = f"__fish_seen_subcommand_from {n}"
        opts(c, cond)
        if c.choices:
            L.append(f"complete -c {prog} -n {_q(cond)} -a {_q(' '.join(c.choices))}")
        if c.path or c.positional:
            L.append(f"complete -c {prog} -n {_q(cond)} -F")
    return "\n".join(L) + "\n"


# ------------------------------------------------------------------ bash
def bash(root: Cmd, prog: str = "gamepad-remapd") -> str:
    fn = "_" + re.sub(r"\W", "_", prog)
    cases = []
    for n, c in root.subs.items():
        value_opts = [f for o in c.opts if o.takes_value and not o.choices for f in o.flags]
        choice_cases = "".join(f"        {'|'.join(o.flags)}) COMPREPLY=($(compgen -W {_q(' '.join(o.choices))} -- \"$cur\")); return;;\n"
                               for o in c.opts if o.choices)
        file_cases = "".join(f"        {'|'.join(o.flags)}) COMPREPLY=($(compgen -f -- \"$cur\")); return;;\n" for o in c.opts if o.path)
        pos = " ".join(c.choices)
        cases.append(f"""    {n})
      case "$prev" in
{choice_cases}{file_cases}      esac
      if [[ $cur == -* ]]; then
        COMPREPLY=($(compgen -W {_q(' '.join(_words(c)))} -- "$cur"))
      else
        COMPREPLY=($(compgen -W {_q(pos)} -- "$cur"{'; [[ ${#COMPREPLY[@]} -eq 0 ]] && COMPREPLY=($(compgen -f -- "$cur"))' if (c.path or c.positional) else ''}))
      fi
      ;;""")
    glob_val = " ".join(f for o in root.opts if o.takes_value for f in o.flags)
    cases_text = "\n".join(cases)
    return f"""# bash completion for {prog} (generated: {prog} completion bash)
{fn}() {{
  local cur prev cmd i
  cur="${{COMP_WORDS[COMP_CWORD]}}"; prev="${{COMP_WORDS[COMP_CWORD-1]}}"
  cmd=""
  for ((i = 1; i < COMP_CWORD; i++)); do
    case "${{COMP_WORDS[i]}}" in
      {glob_val.replace(' ', '|') or '--none'}) ((i++));;
      -*) ;;
      *) cmd="${{COMP_WORDS[i]}}"; break;;
    esac
  done
  if [[ -z $cmd ]]; then
    COMPREPLY=($(compgen -W {_q(' '.join(list(root.subs) + _words(root)))} -- "$cur"))
    return
  fi
  case "$cmd" in
{cases_text}
  esac
}}
complete -o default -F {fn} {prog}
"""


# ------------------------------------------------------------------ zsh
def zsh(root: Cmd, prog: str = "gamepad-remapd") -> str:
    def spec(o: Opt) -> str:
        h = _q(o.help.replace("[", "(").replace("]", ")").replace(":", " "))[1:-1]
        val = ""
        if o.takes_value:
            val = ":value:" + (f"({' '.join(o.choices)})" if o.choices else "_files" if o.path else " ")
        flags = o.flags
        if len(flags) == 1:
            return f"'{flags[0]}[{h}]{val}'"
        return f"'({' '.join(flags)})'{{{','.join(flags)}}}'[{h}]{val}'"

    cmds = " ".join(f"{_q(n + ':' + c.help.replace(':', ' '))}" for n, c in root.subs.items())
    cases = []
    for n, c in root.subs.items():
        args = " \\\n        ".join([spec(o) for o in c.opts] + ([f"'*:value:({' '.join(c.choices)})'"] if c.choices else ["'*:file:_files'"] if c.path else []))
        cases.append(f"      {n}) _arguments {args} ;;" if args else f"      {n}) ;;")
    glob = " \\\n    ".join(spec(o) for o in root.opts)
    fn = re.sub(r"\W", "_", prog)
    cases_text = "\n".join(cases)
    return f"""#compdef {prog}
# zsh completion for {prog} (generated: {prog} completion zsh)
_{fn}() {{
  local -a commands
  commands=({cmds})
  _arguments -C \\
    {glob} \\
    '1: :->cmd' \\
    '*:: :->args'
  case $state in
    cmd) _describe -t commands 'command' commands ;;
    args)
      case $words[1] in
{cases_text}
      esac ;;
  esac
}}
_{fn} "$@"
"""


# ------------------------------------------------------------------ PowerShell
def powershell(root: Cmd, prog: str = "gamepad-remapd") -> str:
    def entries(c: Cmd) -> str:
        items = [f"@({_ps(w)}, {_ps(o.help or w)})" for o in c.opts for w in o.flags] + [f"@({_ps(v)}, {_ps(v)})" for v in c.choices]
        return ", ".join(items)

    subs = ", ".join(f"@({_ps(n)}, {_ps(c.help or n)})" for n, c in root.subs.items())
    cases = "\n".join(f"    {_ps(n)} {{ $items = @({entries(c)}) }}" for n, c in root.subs.items())
    return f"""# PowerShell completion for {prog} (generated: {prog} completion powershell)
Register-ArgumentCompleter -Native -CommandName {prog}, '{prog}.exe' -ScriptBlock {{
  param($wordToComplete, $commandAst, $cursorPosition)
  $words = $commandAst.CommandElements | ForEach-Object {{ $_.ToString() }}
  $cmd = $words | Select-Object -Skip 1 | Where-Object {{ $_ -notlike '-*' }} | Select-Object -First 1
  $items = @({subs}, {entries(root)})
  if ($cmd -and $words.Count -gt 2 -or ($cmd -and $wordToComplete -eq '')) {{
    switch ($cmd) {{
{cases}
    }}
  }}
  $items | Where-Object {{ $_[0] -like "$wordToComplete*" }} | ForEach-Object {{
    [System.Management.Automation.CompletionResult]::new($_[0], $_[0], 'ParameterValue', $_[1])
  }}
}}
"""


GENERATORS: Dict[str, Callable[[Cmd], str]] = {"bash": bash, "zsh": zsh, "fish": fish, "powershell": powershell}


def generate(shell: str, parser: argparse.ArgumentParser) -> str:
    if shell not in GENERATORS:
        raise ValueError(shell)
    return GENERATORS[shell](describe(parser))


# ------------------------------------------------------------------ installation
def detect_shell(env: Optional[dict] = None, nt: Optional[bool] = None) -> str:
    env = os.environ if env is None else env
    if (os.name == "nt") if nt is None else nt:
        return "powershell"
    name = os.path.basename(env.get("SHELL", ""))
    return name if name in SHELLS else "bash"


def install_path(shell: str, env: Optional[dict] = None, home: Optional[Path] = None) -> Optional[Path]:
    env = os.environ if env is None else env
    home = home or Path.home()
    data = Path(env.get("XDG_DATA_HOME") or home / ".local" / "share")
    conf = Path(env.get("XDG_CONFIG_HOME") or home / ".config")
    return {"fish": conf / "fish" / "completions" / "gamepad-remapd.fish",
            "bash": data / "bash-completion" / "completions" / "gamepad-remapd",
            "zsh": data / "zsh" / "site-functions" / "_gamepad-remapd"}.get(shell)


def install(shell: str, parser: argparse.ArgumentParser, out=print, env: Optional[dict] = None, home: Optional[Path] = None) -> int:
    path = install_path(shell, env, home)
    text = generate(shell, parser)
    if path is None:                                        # PowerShell: a profile line is the user's decision
        out("# " + "Add this to your PowerShell profile ($PROFILE), or run:  gamepad-remapd completion powershell | Out-String | Invoke-Expression")
        return 0
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    out(f"{path}")
    return 0


def refresh_installed(parser: argparse.ArgumentParser, env: Optional[dict] = None, home: Optional[Path] = None) -> List[Path]:
    """After an update: rewrite the completion files that were installed earlier (they list the commands of that version)."""
    done = []
    for sh in ("fish", "bash", "zsh"):
        p = install_path(sh, env, home)
        if p is not None and p.is_file():
            p.write_text(generate(sh, parser), encoding="utf-8")
            done.append(p)
    return done
