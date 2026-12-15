"""Rebuild practice rankings from the packaged assessments and update the installed site."""

import argparse
import html
import json
import re
import sys
from pathlib import Path
from catalog_coverage import official_warning, question_summary
from review_json import json_text

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from generated_files import write_changed_files

EVIDENCE_BASES = {
    "authenticated_edition": 0,
    "predominantly_issuer_corroborated": 100,
    "user_approved_reference_scan": 500,
    "unverified": 1000,
    "known_reconstruction": 1000,
}
TIERS = {0: 0, 100: 1, 500: 2, 1000: 3}
PUBLIC_FIELDS = ("evidence_base", "evidence_tier", "concern_points", "index", "concern_counts")


def update_index(document):
    if document["format"] != "uncertainty_index_v1" or document["method_version"] not in (2, 3):
        raise ValueError("Unsupported written-edition assessment method")
    document["method_version"] = 3
    document["evidence_bases"] = EVIDENCE_BASES
    for row in document["entries"]:
        counts = row["concern_counts"]
        if counts is None:
            if any(row[key] is not None for key in PUBLIC_FIELDS):
                raise ValueError(f"Incomplete assessment for {row['unit']}")
            continue
        points = sum(counts[key] * weight for key, weight in document["weights"].items())
        if points != row["concern_points"]:
            raise ValueError(f"Concern counts disagree with the assessment for {row['unit']}")
        history = row["principal_history"]
        kinds = {entry["kind"] for entry in row["evidence"]}
        if "authenticated_edition_reassessment" in kinds:
            category = "authenticated_edition"
        elif "verified_issuer_containment" in kinds:
            category = "predominantly_issuer_corroborated"
        elif "user_approved_reference_scan" in kinds:
            category = "user_approved_reference_scan"
        elif history["provenance_points"] == 0:
            category = "authenticated_edition"
        else:
            category = history["provenance_status"]
        base = EVIDENCE_BASES[category]
        row.update(evidence_base=base, evidence_tier=TIERS[base], index=base + points)


def sort_key(row):
    assessment = row.get("uncertainty_assessment", row)
    tier = assessment["evidence_tier"]
    return (tier if tier is not None else len(TIERS), assessment["concern_points"] or 0,
            -row["year"], -(row["month"] or 0), row["unit"])


def safe_json(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).replace("<", "\\u003c")


def breakdown(assessment):
    if assessment["index"] is None:
        return "<p>No matching completed assessment for the selected source.</p>"
    return (f'<p>Evidence base {assessment["evidence_base"]} + source concerns {assessment["concern_points"]}'
            f' = {assessment["index"]}. Concerns are uncapped; browsing order uses evidence tier before concern points.</p>')


def score(row):
    return str(row["index"]) if row["index"] is not None else "Unassessed"


def replace_once(markup, pattern, replacement):
    result, count = re.subn(pattern, replacement, markup, flags=re.DOTALL)
    if count != 1:
        raise ValueError(f"Expected one {pattern!r} in the installed page, found {count}")
    return result


def reader_page(markup, row):
    def update(match):
        data = json.loads(match[2])
        paper = data["paper"]
        if paper["unit"] != row["unit"]:
            raise ValueError(f"Wrong reader for {row['unit']}")
        summary = paper["uncertainty_assessment"]
        if paper["uncertainty"] == row["index"] and all(summary[key] == row[key] for key in PUBLIC_FIELDS):
            return match[0]
        paper["uncertainty"] = row["index"]
        summary.update((key, row[key]) for key in PUBLIC_FIELDS)
        return match[1] + safe_json(data) + "</script>"

    return replace_once(markup, r'(<script\b[^>]*\bid="page-data"[^>]*>)(.*?)</script>', update)


def review_page(markup, row):
    def update(match):
        stored = json.loads(html.unescape(match[2]))
        # Renamed publications can retain the original source-unit ID here.
        expected = row.copy()
        if stored["unit"] != row["unit"]:
            if "legacy_unit" not in row or stored["unit"] != row["legacy_unit"]:
                raise ValueError(f"Wrong assessment history for {row['unit']}")
            expected["unit"] = expected.pop("legacy_unit")
        if stored == expected:
            return match[0]
        return match[1] + json_text(expected) + "</pre>"

    markup = replace_once(markup, r'(?<=<p>Uncertainty index: <strong>)(?:\d+|Unassessed)(?=</strong>)', score(row))
    markup = replace_once(markup, r'<p>(?:Evidence base \d+ \+ source concerns \d+ = \d+\.[^<]*'
                          r'|No matching completed assessment for the selected source\.)</p>', breakdown(row))
    return replace_once(markup, r'(<summary>Assessment evidence and original source scores</summary><pre>)(.*?)</pre>', update)


def level_page(markup, assessments, listed, root=ROOT):
    # Preserve the installed links, covers and diagnostics while refreshing these card fields.
    cards = list(re.finditer(r'<article\b[^>]*class="paper-card"[^>]*>.*?</article>', markup, re.DOTALL))
    if not cards or any(markup[a.end():b.start()].strip() for a, b in zip(cards, cards[1:])):
        raise ValueError("Expected a single contiguous grid of paper cards")
    ordered = []
    for card in cards:
        unit = re.search(r'<a class="paper-cover" href="\.\./papers/([^"/]+)\.html"', card[0])[1]
        if unit in listed:
            raise ValueError(f"Duplicate catalog card for {unit}")
        listed.add(unit)
        row = assessments[unit]
        order = (1, unit) if row["sample"] else (0, sort_key(row))
        ordered.append((order, row, card[0]))
    output = []
    for rank, (_, row, card) in enumerate(sorted(ordered, key=lambda item: item[0])):
        card = replace_once(card, r'(?<=data-rank=")\d+(?=")', str(rank))
        card = replace_once(card, r'<p class="metadata">.*?<span class="scope">'
                            r'(\d+)(?: of \d+)? questions(?: available)? · ([^<]*?)\.?</span></p>'
                            r'(?:<div class="missing-questions">.*?</div>)?',
                            lambda m: question_summary(row["unit"], int(m[1]), m[2], root,
                                                       sample=row["sample"], partial='class="badge"' in card))
        card = replace_once(card, r'(<div class="paper-launch-links">.*?</div>)'
                            r'(?:<p class="catalog-warning developer-only">.*?</p>)?',
                            lambda m: m[1] + official_warning(row["unit"]))
        output.append(replace_once(card, r'(?<=<span>Uncertainty index: )(?:\d+|Unassessed)(?=</span>)', score(row)))
    intro = markup[:cards[0].start()].replace("in Github additional-assets/", "in GitHub additional-assets/")
    return intro + "".join(output) + markup[cards[-1].end():]


def ranking_changes(root):
    """Prepare all changes before writing. Keep package entry order and the frozen source histories."""
    changes = {}
    index_path = root / "editorial-json/uncertainty_index.json"
    original = index_path.read_bytes()
    document = json.loads(original)
    update_index(document)
    encoded = (json.dumps(document, ensure_ascii=False, indent=2) + "\n").replace("\n", "\r\n").encode("utf-8")
    if encoded != original:
        changes[index_path] = encoded

    def project(path, render, *args):
        text = path.read_bytes().decode("utf-8")
        try:
            updated = render(text, *args)
        except (KeyError, ValueError, TypeError) as error:
            raise ValueError(f"{path}: {error}") from error
        if text != updated:
            changes[path] = updated.encode("utf-8")

    site = root / "astraJLPT"
    assessments = {row["unit"]: row for row in document["entries"]}
    if len(assessments) != len(document["entries"]):
        raise ValueError("Duplicate unit in the practice index")
    for unit, row in assessments.items():
        project(site / "papers" / f"{unit}.html", reader_page, row)
        project(site / "reviews" / f"{unit}.html", review_page, row)
    listed = set()
    for path in sorted((site / "levels").glob("*.html")):
        project(path, level_page, assessments, listed, root)
    if missing := assessments.keys() - listed:
        raise ValueError(f"Missing catalog cards for {sorted(missing)}")
    return changes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true", help="install changed index and site files")
    mode.add_argument("--check", action="store_true", help="report stale files without writing")
    args = parser.parse_args()
    changes = ranking_changes(ROOT)
    if args.write:
        changes = write_changed_files(changes)
    for path in changes:
        print(path.relative_to(ROOT).as_posix())
    print(f"{len(changes)} {'updated' if args.write else 'stale'} ranking files")
    return bool(args.check and changes)


if __name__ == "__main__":
    raise SystemExit(main())
