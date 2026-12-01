"""Offline regression for manual boxes that graze text. Uses Playwright and PyMuPDF."""
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import fitz
from playwright.sync_api import sync_playwright


class ManualRedactionTest(unittest.TestCase):
    def test_partial_letters_in_two_boxes(self):
        html = Path(__file__).resolve().parents[1] / "dist" / "PDF-anonimiseerder.html"
        with TemporaryDirectory() as temp, sync_playwright() as pw:
            source = Path(temp) / "oefening.pdf"
            with fitz.open() as doc:
                page = doc.new_page(width=400, height=300)
                for y, text in [(50, "BLIJFT"), (100, "KOPERTEST"), (160, "VIOLETTEST")]:
                    page.insert_text((50, y), text, fontsize=18)
                doc.save(source)

            browser = pw.chromium.launch(executable_path=os.getenv("CHROME_EXECUTABLE"))
            context = browser.new_context(offline=True, viewport={"width": 1100, "height": 900})
            tab = context.new_page()
            tab.goto(html.as_uri())
            tab.locator("#files").set_input_files(source)
            tab.locator("#download:enabled").wait_for()
            tab.get_by_role("button", name="Bekijken en aanpassen").click()
            layer = tab.locator(".rectLayer").first
            layer.wait_for(state="visible")
            rect = layer.bounding_box()
            for y in (100, 160):
                # Only a band through the middle of the letters is inside the drawn box.
                for x, row, event in [(48, y - 8, "down"), (190, y - 3, "up")]:
                    tab.mouse.move(rect["x"] + x / 400 * rect["width"],
                                   rect["y"] + row / 300 * rect["height"])
                    if event == "down":
                        tab.mouse.down()
                    else:
                        tab.mouse.up()
            self.assertEqual(layer.locator(".redactBox").count(), 2)
            self.assertGreater(layer.locator(".glyphEdge").count(), 0)
            tab.get_by_role("button", name="Doorvoeren").click()
            result = Path(temp) / "resultaat.pdf"
            with tab.expect_download() as downloaded:
                tab.locator("#download:enabled").click()
            downloaded.value.save_as(result)
            browser.close()

            with fitz.open(source) as original, fitz.open(result) as saved:
                self.assertEqual(saved[0].get_text().strip(), "BLIJFT")
                self.assertEqual(saved.version_count, 1)
                self.assertEqual(saved[0].rect, original[0].rect)
                self.assertEqual(saved[0].search_for("BLIJFT"), original[0].search_for("BLIJFT"))


if __name__ == "__main__":
    unittest.main()
