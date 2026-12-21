"""Turn one protocol PDF into Markdown per page (run as a child process: PDF on stdin, JSON on stdout).

Runs once per PDF and exits, so the memory PyMuPDF's layout model takes is freed after every file.
Nothing is written to disk: the PDF is opened from memory.

pymupdf4llm always joins a word broken by a hyphen at the end of a line ("second-" + "generation" ->
"secondgeneration"), which would also turn a code or range that wraps at its hyphen ("21667-" + "1",
"18-" + "65") into a different number. `restore_hyphens` puts back every hyphen the PDF prints at a line
end, so the text says what the page says.
"""

import json
import re
import sys

import pymupdf
import pymupdf4llm

WORD = r"[0-9A-Za-zÀ-ÖØ-öø-ÿ]"


def line_end_breaks(page) -> list[tuple[str, str]]:
    """(left, right) pairs where a printed line ends with "left-" and the next line starts with "right"."""
    flags = pymupdf.TEXTFLAGS_TEXT & ~pymupdf.TEXT_DEHYPHENATE
    lines = []
    for block in page.get_text("dict", flags=flags)["blocks"]:
        for line in block.get("lines", []):
            lines.append("".join(span["text"] for span in line["spans"]))
    pairs = []
    for this, nxt in zip(lines, lines[1:]):
        left = re.search(rf"({WORD}+)-\s*$", this)
        right = re.match(rf"\s*({WORD}+)", nxt)
        # pymupdf4llm joins only when the broken word (with its hyphen) is longer than two characters
        if left and right and len(left.group(1)) + 1 > 2:
            pairs.append((left.group(1), right.group(1)))
    return pairs


def restore_hyphens(markdown: str, pairs: list[tuple[str, str]]) -> str:
    for left, right in pairs:
        markdown = re.sub(rf"(?<![\w-]){re.escape(left)}{re.escape(right)}(?!\w)", f"{left}-{right}", markdown)
    return markdown


def main() -> None:
    data = sys.stdin.buffer.read()
    doc = pymupdf.open(stream=data, filetype="pdf")
    if doc.needs_pass:
        print(json.dumps({"error": "The PDF is password-protected: remove the password and upload it again."}))
        return
    chunks = pymupdf4llm.to_markdown(doc, page_chunks=True, header=False, footer=False, use_ocr=False, show_progress=False)
    pages = []
    for i, c in enumerate(chunks):
        meta = c.get("metadata") or {}
        number = int(meta.get("page_number") or meta.get("page") or i + 1)
        breaks = line_end_breaks(doc[number - 1])
        pages.append({"page": number, "markdown": restore_hyphens(c.get("text") or "", breaks)})
    out = {
        "tool": f"pymupdf {pymupdf.VersionBind}",
        "pageCount": doc.page_count,
        "pages": pages,
        "toc": [[int(level), str(title), int(page)] for level, title, page, *_ in doc.get_toc(simple=True)],
    }
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
