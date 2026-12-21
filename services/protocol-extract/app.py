"""Protocol text extraction for the Demo Hub's feasibility workflow.

GET  /health   -> {"ok": true}
POST /extract  -> the PDF as the request body; needs "Authorization: Bearer <EXTRACT_KEY>".
                  Answers {"tool", "pageCount", "pages": [{"page", "markdown"}], "toc": [[level, title, page]]}.

The PDF is held in memory and passed to a child process (convert.py) through a pipe: never written to disk,
never logged (the log holds the page count and the time taken). One conversion at a time; a second
request meanwhile gets 429. Standard library only; PyMuPDF is imported by the child alone.
"""

import hmac
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 20 * 1024 * 1024
TIMEOUT_S = int(os.environ.get("EXTRACT_TIMEOUT_S", "600"))
CONVERT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert.py")
BUSY = threading.Lock()


def key() -> str:
    return os.environ.get("EXTRACT_KEY", "")


class Handler(BaseHTTPRequestHandler):
    server_version = "protocol-extract"
    sys_version = ""

    def log_message(self, fmt, *args):  # request lines only, never bodies
        sys.stderr.write("%s %s\n" % (self.command, self.path))

    def send_json(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self.send_json(200, {"ok": True})
        else:
            self.send_json(404, {"error": "Not found."})

    def do_POST(self):
        if self.path != "/extract":
            self.send_json(404, {"error": "Not found."})
            return
        expected = key()
        given = self.headers.get("Authorization", "")
        if not expected or not hmac.compare_digest(given.encode(), f"Bearer {expected}".encode()):
            self.send_json(401, {"error": "Not authorised."})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            self.send_json(411, {"error": "Content-Length is required."})
            return
        if length > MAX_BYTES:
            self.send_json(413, {"error": "The file must be 20 MB or less."})
            return
        data = self.rfile.read(length)
        if not data.startswith(b"%PDF-"):
            self.send_json(415, {"error": "The file is not a PDF."})
            return
        if not BUSY.acquire(blocking=False):
            self.send_json(429, {"error": "Another protocol is being extracted: try again in a minute."})
            return
        try:
            started = time.time()
            try:
                run = subprocess.run([sys.executable, "-I", CONVERT], input=data, capture_output=True, timeout=TIMEOUT_S)
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "Extracting the text took too long: paste the text instead."})
                return
            if run.returncode != 0:
                # the child's error output can quote document text: log only its last line's exception type
                last = (run.stderr.decode(errors="replace").strip().splitlines() or ["?"])[-1].split(":")[0][:80]
                sys.stderr.write(f"extract failed: {last}\n")
                self.send_json(422, {"error": "The PDF could not be read (it may be damaged or not a real PDF)."})
                return
            out = json.loads(run.stdout)
            if out.get("error"):
                self.send_json(422, {"error": out["error"]})
                return
            sys.stderr.write(f"extracted {out.get('pageCount')} pages in {time.time() - started:.1f}s\n")
            self.send_json(200, out)
        finally:
            BUSY.release()


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    if not key():
        sys.stderr.write("EXTRACT_KEY is not set: every extraction will be refused.\n")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
