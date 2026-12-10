# EHDS source texts

`content/ehds/regulation.yaml` is generated, never edited by hand. `build-regulation.py` copies each
excerpt from the official texts and stops if any excerpt is not verbatim.

To rebuild after adding an excerpt:

1. Download the official XHTML from the EU Publications Office (EUR-Lex blocks scripted access):
   - EHDS: `curl -sL -H "Accept: application/xhtml+xml" -H "Accept-Language: eng" https://publications.europa.eu/resource/celex/32025R0327`
     (follow the 303 redirect over https)
   - AI Act: the same with `celex/32024R1689`
2. Convert each to plain text, one paragraph per line (strip tags, collapse spaces).
3. `python3 scripts/ehds/build-regulation.py <ehds.txt> <aiact.txt> content/ehds/regulation.yaml`

Annex I is read from its table: one excerpt per priority category (`ehds-annex1-*`).

Cross-check new excerpts against the Official Journal PDF (OJ L, 2025/327, 5.3.2025) before committing.
