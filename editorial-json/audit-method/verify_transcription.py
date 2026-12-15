"""Replay a new unit's typed edit ledger and check its public snapshots and raw sources.

Run from any directory with the unit names as arguments. The source tree is
optional outside the original audit workstation; pass --sources to check it.
"""
import argparse
import hashlib
import json
import re
from copy import deepcopy
from pathlib import Path

EDITORIAL = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def records(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def index(sections):
    entries = [item for section in sections for item in [section, *section["items"]]]
    result = {item["id"]: item for item in entries}
    check(len(result) == len(entries), "Duplicate section or item identity")
    return result


def parts(pointer):
    check(pointer.startswith("/"), f"Expected relative JSON Pointer, found {pointer!r}")
    return [key.replace("~1", "/").replace("~0", "~") for key in pointer[1:].split("/")]


def field_parent(entry, pointer):
    keys = parts(pointer)
    for key in keys[:-1]:
        entry = entry[int(key)] if isinstance(entry, list) else entry[key]
    return entry, int(keys[-1]) if isinstance(entry, list) else keys[-1]


def field(entry, pointer):
    parent, key = field_parent(entry, pointer)
    return parent[key] if isinstance(parent, list) else parent.get(key)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_blind_review(doc, review):
    """Compare a sealed question-only review with the current scored items."""
    unit = doc["unit"]
    allowed = ("id", "type", "content", "stem", "options")
    projected = [
        {"heading": section["heading"], "items": [
            {k: item[k] for k in allowed if k in item}
            for item in section["items"] if item.get("type") != "example"
        ]}
        for section in doc["sections"]
    ]
    digest = hashlib.sha256(canonical(projected).encode("utf-8")).hexdigest()
    check(review["unit"] == unit and digest == review["input_canonical_sha256"],
          f"{unit} stale blind review input")
    questions = {k: q for k, q in index(doc["sections"]).items() if "stem" in q}
    results = {r["item_id"]: r for r in review["results"]}
    check(len(results) == len(review["results"]) == review["questions"] and results.keys() == questions.keys(),
          f"{unit} blind review coverage")
    for k, result in results.items():
        check(result["choice"] in (1, 2, 3, 4) and result["reason"].strip(), f"{unit} blind answer {k}")
    conflicts = [k for k, q in questions.items() if q["key"] != results[k]["choice"]]
    check(conflicts == review["reviewer_disagreements"] and len(results) - len(conflicts) == review["matches"],
          f"{unit} blind answer comparison")
    stars = [k for k, q in questions.items() if "star" in q]
    matches = sum(results[k]["order"] == questions[k]["star"]["order"] for k in stars)
    check(len(stars) == review["star_orders_checked"] and matches == review["star_orders_matching"],
          f"{unit} blind STAR comparison")


def verify(unit, source_root):
    check(re.fullmatch(r"N[1-5]_(?:07|12)_\d{4}", unit), f"Invalid unit {unit}")
    public = EDITORIAL / unit[:2] / unit
    private = EDITORIAL / "private" / unit[:2] / unit
    doc = read(public / f"editorial_{unit}.json")
    baseline_path, = private.rglob(f"principal_baseline_{unit}.json")
    baseline = read(baseline_path)
    ledger = records(private / f"fixlog_{unit}.jsonl")
    cases = records(public / f"unresolved_cases_{unit}.jsonl")
    differences = records(public / f"principal_differences_{unit}.jsonl")
    source_index = read(private / f"index_{unit}.json")
    inventory = source_index["sources"]
    if source_index.get("blind_key_review"):
        verify_blind_review(doc, read(private / source_index["blind_key_review"]))
    witness = doc["provenance"]["source_witness"]
    principal_hash = witness["source_sha256"]
    check(principal_hash == baseline["principal"]["sha256"], f"{unit} baseline source")
    check(doc["unit"] == baseline["unit"] == unit, f"{unit} document identities")
    replay = deepcopy(baseline["sections"])
    previous = index(replay)
    current = index(doc["sections"])
    layout_rows = [r for r in ledger if r.get("target_area") == "layout"]
    # Each group of layout targets is bound to its own pre-edit snapshot.
    layout_replay, layout_hashes, snapshots = {}, {}, {}
    for name in sorted({r.get("layout_baseline", "witness") for r in layout_rows}):
        check(name in ("witness", "supplement"), f"{unit} unknown layout baseline")
        path = private / "audit_work" / f"layout_before_{name}_{unit}.json"
        snapshot = read(path)
        check(snapshot["unit"] == unit, f"{unit} layout baseline identity")
        check(not layout_replay.keys() & snapshot["targets"].keys(), f"{unit} repeated layout targets")
        digest = sha(path)
        snapshots[digest] = snapshot
        layout_replay.update(snapshot["targets"])
        layout_hashes.update(dict.fromkeys(snapshot["targets"], digest))
    # The December frame entries precede the first override snapshot.
    frame = "/render_overrides/content_frames/vocab-b001"
    override_values = {}
    case_ids = {case["case_id"] for case in cases}
    check(len(case_ids) == len(cases), f"{unit} duplicate case IDs")
    seen = set()
    for row in ledger:
        edit_id = row.get("edit_id") or row["id"]
        check(edit_id not in seen and row["unit"] == unit, f"{unit} invalid edit ID {edit_id}")
        seen.add(edit_id)
        k, ptr = row["item_id"], row["field"]
        area = row.get("target_area")
        layout_edit = area == "layout"
        if layout_edit:
            check(row["layout_baseline_sha256"] == layout_hashes[k], f"{edit_id} layout baseline")
            target = layout_replay[k]
        elif area == "render_overrides":
            check(ptr.startswith("/render_overrides/") and k in parts(ptr), f"{edit_id} override target")
            digest = row.get("layout_baseline_sha256")
            if digest:
                check(digest in snapshots, f"{edit_id} unknown override baseline")
                baseline_value = field(snapshots[digest], ptr)
            else:
                check(ptr == frame, f"{edit_id} missing override baseline")
                baseline_value = "none"
            before = override_values.get(ptr, baseline_value)
            check(canonical(before) == canonical(row["before"]), f"{edit_id} prior override {ptr}")
            override_values[ptr] = row["after"]
            target = None
        elif ptr == "" and row["before"] is None:
            section = previous[row["section_id"]]
            check(k not in previous and row["after"]["id"] == k, f"{edit_id} item creation")
            ids = [item["id"] for item in section["items"]]
            previous[k] = deepcopy(row["after"])
            section["items"].insert(ids.index(row["insert_before"]), previous[k])
            target = None
        else:
            target = previous[k]
        if target is not None:
            check(canonical(field(target, ptr)) == canonical(row["before"]), f"{edit_id} prior typed value {k}{ptr}")
            parent, key = field_parent(target, ptr)
            if layout_edit and row["after"] is None:
                del parent[key]
            else:
                parent[key] = deepcopy(row["after"])
        check(row["evidence"] and row["reason"] and row["confidence"] and row["authorization"], edit_id)
        if row.get("baseline_sha256"):
            check(row["baseline_sha256"] == sha(baseline_path), f"{edit_id} baseline binding")
        references = set(row.get("linked_case_ids", []))
        if row.get("case_id"):
            references.add(row["case_id"])
        check(references <= case_ids, f"{edit_id} unknown case")
        if row["confidence"] == "medium":
            check(references, f"{edit_id} missing medium-confidence case")
    for ptr, value in override_values.items():
        check(canonical(value) == canonical(field(doc, ptr)), f"{unit} override replay {ptr}")
    if layout_rows:
        layout_current = {**doc["layout"]["items"], **doc["layout"]["sections"]}
        for k, projected in layout_replay.items():
            check(canonical(projected) == canonical(layout_current[k]), f"{unit} layout replay {k}")
    # A STAR's separately supplied review metadata is optional in the edit
    # stream. Its full content and source-placement bindings are checked by
    # the release schema validator. No other field is removed from equality.
    final_compare = deepcopy(doc["sections"])
    for entry in index(final_compare).values():
        if "star" in entry and "star" not in previous[entry["id"]]:
            del entry["star"]
    check(canonical(replay) == canonical(final_compare), f"{unit} replay differs from final content or order")
    for row in [*cases, *differences]:
        k, ptr = row["item_id"], row["field"]
        value = None if k is None else field(current[k], ptr) if ptr else current[k]
        check(row["unit"] == unit and canonical(value) == canonical(row["current_value"]), f"{unit} stale snapshot {k}{ptr}")
    for case in cases:
        check(case["alternatives"] and case["evidence"] and case["resolution_attempts"], case["case_id"])
        check(case["status"] == "resolved" or case["remaining_uncertainty"], case["case_id"])
        check(case["status"] != "provisional_fix" or "before" in case, case["case_id"])
    diff_ids = {row["difference_id"] for row in differences}
    check(len(diff_ids) == len(differences), f"{unit} duplicate difference IDs")
    for row in differences:
        p = row["principal"]
        check(p["sha256"] == principal_hash and p["locator"] and all(isinstance(n, int) and n > 0 for n in p["physical_pages"]), row["difference_id"])
        check(p["physical_pages"], f"Missing PDF page for {row['difference_id']}")
        check(p["reading_status"] != "unreadable" or p["reading"] is None, row["difference_id"])
        check(set(row["linked_case_ids"]) <= case_ids, row["difference_id"])
    if source_root:
        raw = [row for row in inventory if row.get("path", "").replace("\\", "/").startswith("src/")]
        images = [row["manual_number"] for row in raw if "manual_number" in row]
        check(images == sorted(images) and len(images) == len(set(images)), f"{unit} manual image order")
        for row in raw:
            path = source_root.joinpath(*re.split(r"[/\\]", row["path"])[1:])
            check(path.is_file() and sha(path) == row["sha256"], f"Raw source mismatch: {path}")
    questions = [q for q in current.values() if "stem" in q]
    for q in questions:
        check(len(q["options"]) == 4 and q["key"] in (1, 2, 3, 4), q["id"])
    return {"unit": unit, "questions": len(questions), "edits": len(ledger), "cases": len(cases),
            "differences": len(differences), "baseline_sha256": sha(baseline_path),
            "fixlog_sha256": sha(private / f"fixlog_{unit}.jsonl")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("unit", nargs="+")
    parser.add_argument("--sources", type=Path, help="Original src directory, including 2026_12")
    args = parser.parse_args()
    for name in args.unit:
        print(json.dumps(verify(name, args.sources), ensure_ascii=False))

