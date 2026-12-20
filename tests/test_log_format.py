"""A log call must not pass `{0}`-style arguments as logging (%) arguments: tr() fills `{0}` itself."""
import ast
import re
import unittest
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"


class LogFormat(unittest.TestCase):
    def test_no_brace_placeholders_with_logging_arguments(self):
        bad = []
        for p in SRC.rglob("*.py"):
            for n in ast.walk(ast.parse(p.read_text(encoding="utf-8"))):
                if not (isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
                        and n.func.attr in ("debug", "info", "warning", "error", "exception", "critical") and len(n.args) > 1):
                    continue
                a = n.args[0]
                if (isinstance(a, ast.Call) and getattr(a.func, "id", "") == "tr" and len(a.args) == 1
                        and isinstance(a.args[0], ast.Constant) and re.search(r"\{\d*\}", str(a.args[0].value))):
                    bad.append(f"{p.relative_to(SRC)}:{n.lineno}")
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
