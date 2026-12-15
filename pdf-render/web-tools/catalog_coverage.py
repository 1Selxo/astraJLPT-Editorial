"""Render public catalog warnings for the practice edition and the Official Download."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# Printed labels absent from the 2012 contained-set publication mappings in
# preprocess/{level}/{unit}/publication_mapping_{unit}.json.
OFFICIAL_OMISSIONS = {
    "N1_set_2011_2012": "Q48, 69, 70",
    "N3_set_2011_2012": "Vocabulary Q19, 23",
}

# Original vocabulary and grammar/reading question totals from these units' written audits.
# The two booklets number their questions independently. A worked example has no scored position.
ORIGINAL_PART_TOTALS = {
    "N3_07_2026": (35, 38),
    "N3_2000": (55, 50),
    "N3_2002": (55, 50),
    "N3_2006": (55, 50),
    "N4_12_2009": (40, 47),
    "N4_2000": (40, 47),
    "N4_2002": (40, 47),
    "N4_2006": (40, 47),
}


def question_ranges(numbers):
    ranges = []
    for n in numbers:
        if ranges and n == ranges[-1][1] + 1:
            ranges[-1] = (ranges[-1][0], n)
        else:
            ranges.append((n, n))
    return ", ".join(f"Q{first}" if first == last else f"Q{first}–{last}" for first, last in ranges)


def warning_paragraph(message, explanation="", *, developer=False):
    suffix = f" {explanation}" if explanation else ""
    classes = "catalog-warning developer-only" if developer else "catalog-warning"
    return f'<p class="{classes}"><strong>WARNING: {message}.</strong>{suffix}</p>'


def official_warning(unit):
    if omissions := OFFICIAL_OMISSIONS.get(unit):
        return warning_paragraph(f"Official Download does not have {omissions}", developer=True)
    return ""


def question_summary(unit, count, description, root=ROOT, *, sample=False, partial=False):
    labels = '<span class="source-name">Official sample</span>' if sample else ''
    if partial:
        labels += '<span class="badge">Partial paper</span>'
    if unit in OFFICIAL_OMISSIONS:
        description += "."

    def metadata(quantity):
        return f'<p class="metadata">{labels}<span class="scope">{quantity} · {description}</span></p>'

    ordinary = metadata(f"{count} questions")
    totals = ORIGINAL_PART_TOTALS.get(unit)
    if totals is None:
        return ordinary

    source = root / "editorial-json" / unit.split("_")[0] / unit / f"editorial_{unit}.json"
    document = json.loads(source.read_bytes())
    present = set()
    tasks = set()
    for section in document["sections"]:
        questions = [item["id"] for item in section["items"] if "options" in item and item.get("type") != "example"]
        if questions:
            present.update(questions)
            tasks.add(document["layout"]["sections"][section["id"]]["task"])

    gaps = {}
    for prefix, label, total in (("vocab", "Vocabulary", totals[0]), ("reading", "Grammar/Reading", totals[1])):
        missing = [n for n in range(1, total + 1) if f"{prefix}-q{n:03d}" not in present]
        if missing:
            gaps[label] = missing
    expected = sum(totals)
    omitted = sum(len(numbers) for numbers in gaps.values())
    if len(present) != count or count + omitted != expected:
        raise ValueError(f"{unit}: card count or original numbering disagrees with the released questions")
    if not gaps:
        return ordinary

    heading = metadata(f"{count} of {expected} questions available")
    if len(gaps) == 1:
        label, numbers = next(iter(gaps.items()))
        noun = "question" if omitted == 1 else "questions"
        notice = warning_paragraph(f"{omitted} {label.lower()} {noun} missing ({question_ranges(numbers)})")
    else:
        explanation = ""
        if not tasks.intersection({"cloze", "reading", "paired_reading", "information_retrieval"}):
            explanation = "No playable cloze or reading-comprehension questions."
        notice = warning_paragraph(f"{omitted} questions missing", explanation)
        notice += "<details><summary>Show missing question numbers</summary><ul>"
        for label, numbers in gaps.items():
            notice += f"<li>{label} ({len(numbers)} missing) — {question_ranges(numbers)}.</li>"
        notice += "</ul></details>"
    return heading + '<div class="missing-questions">' + notice + '</div>'
