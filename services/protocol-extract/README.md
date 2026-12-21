# Protocol text extraction (feasibility workflow)

Turns a customer's protocol PDF into Markdown per page, with headings, tables and page numbers, for the Demo Hub's
feasibility workflow (`/feasibility`, Protocol step). It runs on BC Platforms' own Render account as the web service
`bc-protocol-extract` (see `render.yaml`): no AI, nothing sent to a third party.

- `GET /health` answers `{"ok": true}`.
- `POST /extract` takes the PDF as the body (at most 20 MB) and needs `Authorization: Bearer <EXTRACT_KEY>`.
  It answers `{"tool", "pageCount", "pages": [{"page", "markdown"}], "toc"}`. 401 without the key, 413 too large,
  415 not a PDF, 422 unreadable or password-protected, 429 while another PDF is converted, 504 after 10 minutes.
- The PDF stays in memory: `app.py` (standard library only) passes it through a pipe to `convert.py`, a child process
  that exits after each PDF, so its memory is freed. Nothing is written to disk; the log holds page counts and times only.
- `convert.py` uses `pymupdf4llm.to_markdown` (page chunks, running headers and footers removed, OCR off: scanned
  PDFs give no text) and puts back every hyphen the PDF prints at a line end: pymupdf4llm joins "second-" +
  "generation" into "secondgeneration", which would also turn "21667-" + "1" into "216671".
- Measured on fictional protocols, one CPU: 72 pages in 17 s, 152 pages in 35 s, at most about 400 MB. The free
  instance has a fraction of one CPU, so a long protocol takes a few minutes there; the hub runs it as a background job.
  The hub wakes the sleeping service when someone opens the Protocol step.

## Licence

PyMuPDF and pymupdf4llm (Artifex) are dual-licensed: **GNU AGPL-3.0 or the Artifex commercial licence**. They are
used unmodified. BC Platforms chose PyMuPDF in December 2026 (the user's decision); how BC Platforms complies (the
AGPL's terms, for example offering this service's source to its users, or a commercial licence from Artifex) is BC
Platforms' step to settle.

## Run and test

```bash
python3 -m venv .venv && . .venv/bin/activate && pip install -r services/protocol-extract/requirements.txt
EXTRACT_KEY=dev-key PORT=8000 python -I services/protocol-extract/app.py
python -I -m unittest discover -s services/protocol-extract/tests     # or: pnpm test:extract (inside the venv)
python -I services/protocol-extract/tests/make_fixtures.py             # rebuild the fictional test PDFs and the e2e fixture
```

The hub uses it when `PROTOCOL_EXTRACT_URL` and `PROTOCOL_EXTRACT_KEY` are set; `PROTOCOL_EXTRACT_FIXTURE`
(e2e) serves `tests/e2e/fixtures/protocol-extract.json` without a request. Every test PDF is fictional.
