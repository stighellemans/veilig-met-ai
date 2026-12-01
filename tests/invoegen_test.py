"""Test the live extension against an isolated, local ChatGPT draft fixture."""
import os
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


class InsertReviewTest(unittest.TestCase):
    def test_guides_before_inserting_and_invalidates_old_confirmation(self):
        ext = Path(__file__).resolve().parents[1] / "extensie"
        with TemporaryDirectory() as profile, sync_playwright() as pw:
            context = pw.chromium.launch_persistent_context(
                profile, executable_path=os.getenv("CHROME_EXECUTABLE"), channel="chromium",
                args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}",
                      "--host-resolver-rules=MAP * ~NOTFOUND", "--disable-background-networking"],
            )
            url = "https://chatgpt.com/"
            fixture = '<form><textarea id="prompt-textarea"></textarea></form>'
            context.route(re.compile("^https?://"), lambda route: route.fulfill(
                content_type="text/html", body=fixture) if route.request.url == url else route.abort())
            chat = context.new_page()
            chat.goto(url)
            with context.expect_page() as tab:
                chat.locator("#vt-indicator").click()
            workspace = tab.value
            expect(workspace.locator(".hero h1")).to_have_text("Anonimiseer persoonsgegevens")
            expect(workspace.locator(".hero > :not(h1)")).to_have_count(0)
            insert = workspace.get_by_role("button", name="Invoegen in ChatGPT")
            question = workspace.get_by_role("radiogroup", name="Heb je de inhoud nagekeken op persoonsgegevens?")
            yes = question.get_by_role("radio", name="Ja", exact=True)
            no = question.get_by_role("radio", name="Nee", exact=True)
            expect(no).to_be_checked()
            expect(yes).to_be_disabled()
            hint = workspace.locator("#insertHint")
            editor = chat.locator("textarea")
            insert.click()
            expect(workspace.locator("#pick")).to_be_focused()
            expect(hint).to_contain_text("Voeg eerst")
            expect(editor).to_have_value("")

            # Real paste listener and review controls, using fictitious text only.
            workspace.evaluate("""() => {
              const data = new DataTransfer();
              data.setData('text/plain','Zilverproef klaar');
              document.body.dispatchEvent(new ClipboardEvent('paste', {
                bubbles: true, cancelable: true, clipboardData: data
              }));
            }""")
            expect(yes).to_be_enabled()
            expect(no).to_be_checked()
            insert.focus()
            insert.press("Enter")
            expect(yes).to_be_focused()
            expect(no).to_be_checked()
            expect(yes).not_to_be_checked()
            expect(hint).to_contain_text("kies ‘Ja’")
            expect(editor).to_have_value("")

            for width in (1280, 1032, 768, 600, 390, 320):
                workspace.set_viewport_size({"width": width, "height": 900})
                panel = workspace.locator(".actions").bounding_box()
                local = workspace.get_by_text("Volledig lokaal op dit toestel", exact=True).bounding_box()
                self.assertAlmostEqual(local["y"] + local["height"] / 2,
                                       panel["y"] + panel["height"] / 2, delta=1)
                answers, button = workspace.locator(".reviewAnswers").bounding_box(), insert.bounding_box()
                self.assertLess(local["x"] + local["width"], button["x"])
                self.assertLessEqual(answers["y"] + answers["height"], button["y"])
                self.assertLess(button["y"] - answers["y"] - answers["height"], 30)
                self.assertTrue(button["x"] <= answers["x"] < button["x"] + button["width"])
                self.assertLessEqual(button["x"] + button["width"], width)
                if width >= 950:
                    download = workspace.locator("#download").bounding_box()
                    skip = workspace.locator("#skip").bounding_box()
                    self.assertAlmostEqual(skip["y"], button["y"], delta=1)
                    self.assertAlmostEqual(download["y"], button["y"], delta=1)
                    self.assertAlmostEqual(button["x"] - skip["x"] - skip["width"], 8, delta=1)
                    self.assertAlmostEqual(skip["x"] - download["x"] - download["width"], 8, delta=1)

            no.focus()
            no.press("ArrowLeft")
            expect(yes).to_be_checked()
            expect(no).not_to_be_checked()
            expect(editor).to_have_value("")
            no.click()
            insert.click()
            expect(yes).to_be_focused()
            expect(no).to_be_checked()
            expect(editor).to_have_value("")
            yes.press("Space")
            expect(hint).to_be_empty()
            workspace.locator("#field0").fill("Zilverproef")
            expect(workspace.locator("#list")).to_contain_text("1 treffer")
            expect(no).to_be_checked()
            expect(yes).not_to_be_checked()
            insert.click()
            expect(yes).to_be_focused()
            expect(editor).to_have_value("")
            yes.check()
            expect(editor).to_have_value("")
            with workspace.expect_event("close"):
                insert.click()
            self.assertIn("klaar", editor.input_value())
            self.assertNotIn("Zilverproef", editor.input_value())
            context.close()


if __name__ == "__main__":
    unittest.main()
