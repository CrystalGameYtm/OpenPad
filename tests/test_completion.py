"""Shell completion scripts are generated from the argparse parser."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from gamepad_remapd import cli
from gamepad_remapd.tools import completion as cp


class Describe(unittest.TestCase):
    def test_tree_follows_the_parser(self):
        root = cp.describe(cli.build_parser())
        self.assertIn("serve", root.subs)
        self.assertIn("completion", root.subs)
        self.assertTrue(any("--privileged" in o.flags for o in root.subs["serve"].opts))
        self.assertEqual(root.subs["completion"].choices, ["bash", "zsh", "fish", "powershell"])
        self.assertTrue(any(o.path for o in root.opts if "--config" in o.flags))

    def test_every_shell_mentions_every_command(self):
        root = cp.describe(cli.build_parser())
        for sh in cp.SHELLS:
            text = cp.generate(sh, cli.build_parser())
            for name in root.subs:
                self.assertIn(name, text, f"{sh}: {name}")
            self.assertIn("canary", text)

    def test_quotes_in_help_do_not_break_the_scripts(self):
        text = cp.generate("fish", cli.build_parser())
        self.assertNotIn("\n\n\n", text)
        self.assertIn("-l version -d 'show program'\\''s version number and exit'", text)


@unittest.skipUnless(shutil.which("bash"), "bash is needed")
class BashBehaviour(unittest.TestCase):
    def complete(self, *words):
        with tempfile.TemporaryDirectory() as td:
            f = Path(td) / "c.bash"
            f.write_text(cp.generate("bash", cli.build_parser()), encoding="utf-8")
            quoted = " ".join("'" + w + "'" for w in words)
            script = (f"source {f}; COMP_WORDS=({quoted}); COMP_CWORD=$((${{#COMP_WORDS[@]}}-1)); "
                      "_gamepad_remapd; echo \"${COMPREPLY[*]}\"")
            return subprocess.run(["bash", "-c", script], capture_output=True, text=True).stdout.split()

    def test_commands_options_and_choices(self):
        self.assertIn("serve", self.complete("gamepad-remapd", ""))
        self.assertEqual(self.complete("gamepad-remapd", "serve", "--priv"), ["--privileged"])
        self.assertEqual(sorted(self.complete("gamepad-remapd", "update", "--")), ["--canary", "--check", "--stable"])
        self.assertEqual(self.complete("gamepad-remapd", "completion", ""), ["bash", "zsh", "fish", "powershell"])

    def test_a_global_option_value_is_not_taken_for_the_command(self):
        self.assertIn("--canary", self.complete("gamepad-remapd", "--config-dir", "/x", "update", "--"))


class Install(unittest.TestCase):
    def test_install_and_refresh(self):
        with tempfile.TemporaryDirectory() as td:
            home, out = Path(td), []
            env = {"SHELL": "/usr/bin/fish"}
            self.assertEqual(cp.detect_shell(env, nt=False), "fish")
            self.assertEqual(cp.detect_shell(env, nt=True), "powershell")
            self.assertEqual(cp.refresh_installed(cli.build_parser(), env, home), [])        # nothing installed: nothing written
            cp.install("fish", cli.build_parser(), out.append, env, home)
            path = home / ".config" / "fish" / "completions" / "gamepad-remapd.fish"
            self.assertTrue(path.is_file())
            path.write_text("old", encoding="utf-8")
            self.assertEqual(cp.refresh_installed(cli.build_parser(), env, home), [path])
            self.assertIn("complete -c gamepad-remapd", path.read_text(encoding="utf-8"))

    def test_powershell_prints_a_hint(self):
        out = []
        self.assertEqual(cp.install("powershell", cli.build_parser(), out.append), 0)
        self.assertIn("$PROFILE", out[0])


if __name__ == "__main__":
    unittest.main()
