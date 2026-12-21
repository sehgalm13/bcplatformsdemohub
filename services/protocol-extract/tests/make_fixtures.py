"""Makes the FICTIONAL test protocols (PDF) and the e2e extraction fixture. Nothing here is a real protocol.

    python -I services/protocol-extract/tests/make_fixtures.py   (with pymupdf and pymupdf4llm installed)

Writes:
  services/protocol-extract/tests/fixtures/fictional-protocol.pdf  6+ pages: headings, tables, a footnote,
      running header and footer, a code list that runs over a page break (used by test_app.py)
  tests/e2e/fixtures/protocol-extract.pdf   the e2e protocol (same sentences as protocol-ai.json's reading quotes)
  tests/e2e/fixtures/protocol-extract.json  what the service returns for it (PROTOCOL_EXTRACT_FIXTURE)
"""

import json
import os
import subprocess
import sys

import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
CSS = """
body { font-family: serif; font-size: 10.5pt; }
h1 { font-size: 14pt; margin-top: 14pt; } h2 { font-size: 12pt; margin-top: 10pt; }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } th, td { border: 1px solid #555; padding: 3pt; }
.title { text-align: center; font-size: 13pt; } .fn { font-size: 8.5pt; }
"""
FILLER = (
    "Real-world data have become an important complement to randomised trials for describing how treatments are used "
    "in routine care. This section gives the background to the research question and is not needed to define the study population. "
)


def table(head, rows, caption=""):
    out = f"<p><b>{caption}</b></p>" if caption else ""
    out += "<table><tr>" + "".join(f"<th>{c}</th>" for c in head) + "</tr>"
    for r in rows:
        out += "<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>"
    return out + "</table>"


def render(body: str, path: str, header: str) -> None:
    story = pymupdf.Story(html=f"<html><body>{body}</body></html>", user_css=CSS)
    tmp = path + ".tmp"
    writer = pymupdf.DocumentWriter(tmp)
    page_rect = pymupdf.paper_rect("a4")
    more = 1
    while more:
        dev = writer.begin_page(page_rect)
        more, _ = story.place(page_rect + (56, 70, -56, -70))
        story.draw(dev)
        writer.end_page()
    writer.close()
    doc = pymupdf.open(tmp)
    for p in doc:  # running header and footer, as protocols have them
        p.insert_text((56, 40), header, fontsize=7)
        p.insert_text((page_rect.width / 2 - 30, page_rect.height - 36), f"Page {p.number + 1} of {doc.page_count}", fontsize=7)
    doc.save(path, garbage=4, deflate=True)
    os.remove(tmp)


def long_protocol() -> str:
    h = ['<p class="title"><b>NON-INTERVENTIONAL STUDY PROTOCOL – FICTIONAL TEST DOCUMENT</b></p>',
         '<p class="title">Comparative effectiveness of drug A versus drug B as first-line therapy in EGFR-mutated advanced '
         "non-small cell lung cancer: a retrospective cohort study (fictional)</p>",
         "<h1>1 Background and rationale</h1>"]
    h += [f"<p>{FILLER * 3}</p>"] * 5
    h += ["<h1>2 Study design</h1>",
          "<p>This is a retrospective cohort study with an active comparator, new-user design. The index date (Day 0) is the date of "
          "the first administration of drug A or drug B in the first line. The study period runs from 1 January 2016 to 31 December 2024.</p>",
          table(["Window", "Definition", "Days relative to index"], [
              ["Washout", "No prior systemic anticancer therapy for NSCLC", "−365 to −1"],
              ["Baseline (covariate assessment)", "Demographics, comorbidities, ECOG, smoking status", "−180 to 0"],
              ["Follow-up", "From index until death, end of data, loss to follow-up or 31 December 2024, whichever comes first", "0 to end"],
          ], "Table 1. Study windows"),
          "<p>Patients who switch to the comparator drug are censored at the switch date (sensitivity analysis only).<sup>1</sup></p>",
          "<h1>3 Study population</h1><h2>3.1 Inclusion criteria</h2>",
          table(["#", "Criterion", "Operational definition"], [
              ["I1", "Adults aged 18 years or older at index", "Age calculated from year of birth"],
              ["I2", "Diagnosis of NSCLC", "ICD-10 C34 with histology not small cell (see Appendix A)"],
              ["I3", "Advanced disease", "Stage IIIB, IIIC or IV at index"],
          ], "Table 2. Inclusion criteria"),
          "<h2>3.2 Exclusion criteria</h2>",
          table(["#", "Criterion", "Operational definition"], [
              ["E1", "Prior systemic therapy for NSCLC", "Any antineoplastic agent (ATC L01) in the washout window"],
              ["E2", "Other primary cancer within 5 years before index", "ICD-10 C00–C97 other than C34 and C44"],
          ], "Table 3. Exclusion criteria"),
          "<h1>4 Statistical analysis</h1>"]
    h += [f"<p>{FILLER * 3}</p>"] * 4
    h += ['<p class="fn"><sup>1</sup> In the primary analysis, patients are not censored at switching.</p>',
          "<h1>Appendix A. Code lists</h1>"]
    rows = [["Condition", "ICD-10", "C34.1", "Upper lobe, bronchus or lung"], ["Drug", "ATC", "L01EB04", "Drug A (fictional label)"],
            ["Measurement", "LOINC", "21667-1", "EGFR gene mutations found"]]
    rows += [["Comorbidity", "ICD-10", f"I{10 + i}.{i % 10}", f"Comorbidity code row {i + 1}"] for i in range(40)]
    h.append(table(["Domain", "System", "Code", "Label"], rows, "Table A1. Codes used in the study definitions"))
    return "".join(h)


def e2e_protocol() -> str:
    return "".join([
        '<p class="title"><b>Study title: Real-world outcomes of first-line treatment in EGFR-mutated advanced non-small cell lung cancer '
        "(fictional protocol for tests)</b></p>",
        "<h1>1 Background</h1>", f"<p>{FILLER * 2}</p>",
        "<h1>2 Study design</h1>",
        "<p>Design: a retrospective cohort study comparing two first-line treatment groups.</p>",
        "<p>Index date: the start of first-line systemic treatment.</p>",
        "<p>Arms: patients starting a third-generation EGFR inhibitor, and patients starting a first- or second-generation EGFR inhibitor.</p>",
        "<p>Study period: patients diagnosed between 2016 and 2023 in Germany, France and Finland.</p>",
        "<h1>3 Study population</h1>",
        "<h2>3.1 Inclusion criteria</h2>",
        "<p>1. Adults aged 18 years or older at diagnosis of non-small cell lung cancer, stage IIIB or IV.</p>",
        "<p>2. EGFR mutation detected in tumour tissue or plasma.</p>",
        "<p>3. At least 6 months of follow-up after the index date, unless the patient died earlier.</p>",
        "<h2>3.2 Exclusion criteria</h2>",
        "<p>1. Any other primary malignancy within 5 years before the index date.</p>",
        "<p>2. Participation in an interventional clinical trial during first-line treatment.</p>",
        "<h1>4 Variables</h1>",
        "<p>Outcome: overall survival, from the index date to death from any cause.</p>",
        "<p>Covariates: age, sex, stage at diagnosis, ECOG performance status and brain metastases at baseline.</p>",
        "<h1>5 References</h1>", f"<p>{FILLER}</p>",
        "<h1>Appendix A. Code lists</h1>",
        table(["Domain", "System", "Code", "Label"], [
            ["Condition", "ICD-10", "C34", "Malignant neoplasm of bronchus and lung"],
            ["Measurement", "LOINC", "21667-1", "EGFR gene mutations found"],
        ], "Table A1. Codes"),
    ])


def main() -> None:
    os.makedirs(os.path.join(HERE, "fixtures"), exist_ok=True)
    render(long_protocol(), os.path.join(HERE, "fixtures", "fictional-protocol.pdf"), "EXP-RWE-001 · Version 2.0 · FICTIONAL")
    e2e_pdf = os.path.join(ROOT, "tests", "e2e", "fixtures", "protocol-extract.pdf")
    render(e2e_protocol(), e2e_pdf, "E2E-001 · FICTIONAL")
    with open(e2e_pdf, "rb") as f:
        run = subprocess.run([sys.executable, "-I", os.path.join(HERE, "..", "convert.py")], input=f.read(), capture_output=True, check=True)
    out = json.loads(run.stdout)
    with open(os.path.join(ROOT, "tests", "e2e", "fixtures", "protocol-extract.json"), "w") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write("\n")
    print("pages:", out["pageCount"])


if __name__ == "__main__":
    main()
