"""Protocol text extraction for the Demo Hub's feasibility workflow.

GET  /health   -> {"ok": true}
POST /extract  -> the PDF as the request body; needs "Authorization: Bearer <EXTRACT_KEY>".
                  Answers {"tool", "pageCount", "pages": [{"page", "markdown"}], "toc": [[level, title, page]]},
                  or {"error": "..."}.

The key, size and file type are checked first (401, 411, 413, 415). After that the answer is 200 at once and
the body is kept open: a space every few seconds while the PDF waits its turn and converts (JSON ignores
leading spaces), then the result or {"error"}. On the free plan a long protocol takes many minutes, longer
than Node's fetch (5 minutes without headers) or a proxy would wait for a silent answer.

The PDF is held in memory and passed to a child process (convert.py) through a pipe: never written to disk,
never logged (the log holds the page count and the time taken). One conversion at a time; up to MAX_WAITING
more wait their turn, beyond that 429. Standard library only; PyMuPDF is imported by the child alone.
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
TIMEOUT_S = int(os.environ.get("EXTRACT_TIMEOUT_S", "2400"))
TICK_S = float(os.environ.get("EXTRACT_TICK_S", "10"))
MAX_WAITING = 3
CONVERT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert.py")
BUSY = threading.Lock()
WAITING = threading.Semaphore(MAX_WAITING + 1)  # the one converting and those waiting


class ClientGone(Exception):
    pass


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
        if not WAITING.acquire(blocking=False):
            self.send_json(429, {"error": "Several protocols are waiting to be extracted: try again in a few minutes."})
            return
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Accel-Buffering", "no")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            self.tick()
            while not BUSY.acquire(timeout=TICK_S):
                self.tick()
            try:
                self.finish_json(self.convert(data))
            finally:
                BUSY.release()
        except ClientGone:
            sys.stderr.write("client went away: extraction stopped\n")
        finally:
            WAITING.release()

    def tick(self) -> None:
        try:
            self.wfile.write(b" ")
            self.wfile.flush()
        except OSError as e:
            raise ClientGone() from e

    def finish_json(self, body: dict) -> None:
        try:
            self.wfile.write(json.dumps(body).encode())
            self.wfile.flush()
        except OSError as e:
            raise ClientGone() from e

    def convert(self, data: bytes) -> dict:
        started = time.time()
        child = subprocess.Popen([sys.executable, "-I", CONVERT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        out = err = b""
        first = True
        try:
            while True:
                try:
                    out, err = child.communicate(input=data if first else None, timeout=TICK_S)
                    break
                except subprocess.TimeoutExpired:
                    first = False
                    if time.time() - started > TIMEOUT_S:
                        child.kill()
                        child.communicate()
                        return {"error": "Extracting the text took too long: paste the text instead."}
                    self.tick()
        except ClientGone:
            child.kill()
            child.communicate()
            raise
        if child.returncode != 0:
            # the child's error output can quote document text: log only its last line's exception type
            last = (err.decode(errors="replace").strip().splitlines() or ["?"])[-1].split(":")[0][:80]
            sys.stderr.write(f"extract failed: {last}\n")
            return {"error": "The PDF could not be read (it may be damaged or not a real PDF)."}
        result = json.loads(out)
        if not result.get("error"):
            sys.stderr.write(f"extracted {result.get('pageCount')} pages in {time.time() - started:.1f}s\n")
        return result


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    if not key():
        sys.stderr.write("EXTRACT_KEY is not set: every extraction will be refused.\n")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
