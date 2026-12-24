"""The Web UI's files refer only to files that exist, and every stylesheet is linked."""
import re
import unittest
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "src" / "gamepad_remapd" / "web" / "static"


class WebAssets(unittest.TestCase):
    def setUp(self):
        self.index = (STATIC / "index.html").read_text(encoding="utf-8")

    def test_files_named_in_index_exist(self):
        for url in re.findall(r'(?:href|src)="/static/([^"]+)"', self.index):
            self.assertTrue((STATIC / url).is_file(), url)

    def test_every_stylesheet_is_linked(self):
        for css in STATIC.glob("*.css"):
            self.assertIn(f"/static/{css.name}", self.index)

    def test_built_stylesheet_has_the_picker_styles(self):
        """app.css is built from frontend/css/; a stale build would leave the picker unstyled."""
        css = (STATIC / "app.css").read_text(encoding="utf-8")
        for name in ("picker", "pk-pad", "pk-mouse-svg", "pk-kbd", "pk-key", "pk-btn", "pk-shape"):
            self.assertIn("." + name, css)

    def test_js_imports_resolve(self):
        for js in (STATIC / "js").glob("*.js"):
            for name in re.findall(r"^import [^;]*?from '(\./[^']+)'", js.read_text(encoding="utf-8"), re.M):
                self.assertTrue((js.parent / name).is_file(), f"{js.name} -> {name}")


if __name__ == "__main__":
    unittest.main()
