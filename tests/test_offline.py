"""Smoke tests that use only bundled, fictional data."""

import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "Studio"))
from core import DEMO, Selector, analyze, demo, extract, check
from browser import Browser
from interaction import Frame


class OfflineTests(unittest.TestCase):
    def test_identifier_keeps_leading_zeros(self):
        url = DEMO + "members"
        html = demo(url)
        table = analyze(html, url)[0]
        rows = extract(Selector(html)._root, url, table)
        self.assertEqual(rows[0][1], "001023")
        self.assertEqual(table["fields"][1]["type"], "标识符")

    def test_empty_card_uses_label_and_absolute_link(self):
        html = '<html><body><a aria-label="文章" href="/posts/7"></a></body></html>'
        links = next(g for g in analyze(html, DEMO) if g["title"] == "链接")
        self.assertEqual(
            extract(Selector(html)._root, DEMO, links), [["文章", DEMO + "posts/7"]]
        )

    def test_private_url_rejected(self):
        with self.assertRaises(ValueError):
            check("http://127.0.0.1/")

    def test_browser_selection(self):
        b = Browser()
        try:
            html, url = b.visit(DEMO, {})
            self.assertEqual(url, DEMO)
            self.assertGreater(len(b.capture()), 100)
            frame = Frame(b)
            img = next(i for i in frame.nodes if i["tag"] == "img")
            x, y, w, h = img["box"]
            hit = frame.hit({"x": x + w / 2, "y": y + h / 2})
            self.assertEqual(len(hit["box"]), 6)
            self.assertTrue(frame.region({"rect": img["box"]}))
        finally:
            b.close()


if __name__ == "__main__":
    unittest.main()
