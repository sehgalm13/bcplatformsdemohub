"""Tests for the extraction service, on FICTIONAL PDFs only.

    python -I -m unittest discover -s services/protocol-extract/tests   (pymupdf and pymupdf4llm installed)
"""

import json
import os
import sys
import threading
import unittest
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
os.environ["EXTRACT_KEY"] = "test-key"
os.environ["EXTRACT_TICK_S"] = "0.2"

import app  # noqa: E402
import pymupdf  # noqa: E402


def hyphen_pdf() -> bytes:
    """Lines that end in a hyphen: a compound word, an age range and a LOINC code wrapping at their hyphens."""
    doc = pymupdf.open()
    page = doc.new_page()
    lines = ["Patients aged 18-", "65 years, tested with LOINC 21667-", "1 and treated with a second-", "generation inhibitor."]
    for i, line in enumerate(lines):
        page.insert_text((72, 100 + 14 * i), line, fontsize=11)
    return doc.tobytes()


class ServiceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.Handler)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def post(self, body: bytes, key: str | None = "test-key"):
        req = urllib.request.Request(f"{self.base}/extract", data=body, method="POST")
        if key is not None:
            req.add_header("Authorization", f"Bearer {key}")
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                body = r.read()
                # the answer starts with spaces sent while the PDF waits and converts
                out = json.loads(body)
                return (422 if out.get("error") else r.status), out
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def fixture(self) -> bytes:
        with open(os.path.join(HERE, "fixtures", "fictional-protocol.pdf"), "rb") as f:
            return f.read()

    def test_health(self):
        with urllib.request.urlopen(f"{self.base}/health") as r:
            self.assertEqual(json.loads(r.read()), {"ok": True})

    def test_refuses_without_the_key(self):
        self.assertEqual(self.post(self.fixture(), key=None)[0], 401)
        self.assertEqual(self.post(self.fixture(), key="wrong")[0], 401)

    def test_refuses_non_pdf_and_large_files(self):
        self.assertEqual(self.post(b"hello, not a pdf")[0], 415)
        old = app.MAX_BYTES
        app.MAX_BYTES = 10
        try:
            self.assertEqual(self.post(self.fixture())[0], 413)
        finally:
            app.MAX_BYTES = old

    def test_waits_its_turn_and_keeps_the_answer_open(self):
        # while another conversion runs, the request waits (spaces keep the answer open), then converts
        app.BUSY.acquire()
        threading.Timer(0.8, app.BUSY.release).start()
        req = urllib.request.Request(f"{self.base}/extract", data=hyphen_pdf(), method="POST")
        req.add_header("Authorization", "Bearer test-key")
        with urllib.request.urlopen(req, timeout=120) as r:
            body = r.read()
        self.assertTrue(body.startswith(b" "), "spaces first")
        self.assertIn("21667-1", json.loads(body)["pages"][0]["markdown"])

    def test_too_many_waiting(self):
        taken = 0
        while app.WAITING.acquire(blocking=False):
            taken += 1
        try:
            self.assertEqual(self.post(self.fixture())[0], 429)
        finally:
            for _ in range(taken):
                app.WAITING.release()

    def test_damaged_pdf_is_an_error_in_words(self):
        status, out = self.post(b"%PDF-1.7\nnot really a pdf")
        self.assertEqual(status, 422)
        self.assertIn("could not be read", out["error"])

    def test_extracts_headings_tables_and_pages(self):
        status, out = self.post(self.fixture())
        self.assertEqual(status, 200)
        self.assertGreaterEqual(out["pageCount"], 4)
        self.assertEqual([p["page"] for p in out["pages"]], list(range(1, out["pageCount"] + 1)))
        text = "\n".join(p["markdown"] for p in out["pages"])
        self.assertIn("3.1 Inclusion criteria", text)
        self.assertRegex(text, r"\|\s*I1\s*\|\s*Adults aged 18 years or older at index\s*\|")
        self.assertIn("−365 to −1", text)  # characters kept exactly
        self.assertIn("C00–C97", text)
        self.assertEqual(text.count("Comorbidity code row"), 40)  # the code list over a page break, every row
        self.assertNotRegex(text, r"Page \d+ of \d+")  # running footer removed
        self.assertNotIn("EXP-RWE-001 · Version 2.0", text)  # running header removed

    def test_keeps_hyphens_printed_at_line_ends(self):
        status, out = self.post(hyphen_pdf())
        self.assertEqual(status, 200)
        text = out["pages"][0]["markdown"]
        self.assertIn("18-65", text)
        self.assertIn("21667-1", text)
        self.assertIn("second-generation", text)
        self.assertNotIn("216671", text)


if __name__ == "__main__":
    unittest.main()
