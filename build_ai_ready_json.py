"""Regenerate the five shareable written-paper JSON files from editorial-json/."""

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path
from generated_files import write_changed_files

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "rubi-restore" / "tools"))
from ruby_core import PROJECTION_VERSION, Projection, iter_fields, json_hash
sys.path.insert(0, str(ROOT / "pdf-render" / "web-tools"))
from llm_figures import embed_corrected_figures
from question_data import validate_answer_keys
sys.path.insert(0, str(ROOT / "pdf-render" / "tools"))
from release_contract import read_snapshot

LEVELS = ("N1", "N2", "N3", "N4", "N5")
OLD_LEVELS = {"1級": "N1", "2級": "N2", "3級": "N4", "4級": "N5"}
SOURCE_SCHEMA = "4.1.0"
MAX_BYTES = 20_000_000
ONLINE_SOURCE = "https://github.com/astraJLPT/astraJLPT-Editorial/blob/main/editorial-json/{unit_prefix}/{unit}/editorial_{unit}.json"


def keep(names="", **children):
    """A field with no child rule is copied with its original JSON type and value."""
    return dict.fromkeys(names.split()) | children


# "*" visits each original ID in a map. Lists retain their original order.
ITEM_LAYOUT = keep(
    "content_role",
    printed_label=keep("value"),
    notes=keep("start end"),
    shared_note_anchors=keep("definitions_item"),
    paired_structure=keep("labels"),
    document_role=keep("role"),
    question_table=keep("question_id table_index"),
    historical_target_row=keep("context_id"),
    historical_context_keep=keep("questions", query_for=keep("id")),
    historical_example_target_row=keep("target_text"),
    historical_graph_after=keep("question_id associated_question_ids"),
    historical_figure_beside_question=keep("question_id"),
    historical_inline_label=keep("text"),
    historical_options=keep(
        "keys", aligned_pairs=keep("keys"), braced_prefix=keep("text"), braced_suffix=keep("text")
    ),
    historical_native_diagrams=keep("slot", panels=keep("kind choice topology")),
    historical_inline_dialogue_question=keep("label"),
    historical_label_answer=keep("context_id label shared_instruction"),
    historical_answer_list=keep("shared_prompt_owner"),
    vertical_paired_label=keep("label"),
    paired_label_presentation=keep("display_label source_label"),
    context_label=keep("text", following_context=keep("id")),
    decision_tree=keep("outcomes", levels=keep("labels prompt")),
    table_captions=keep(captions=keep("table_index text")),
    cloze_panel_headers=keep(panels=keep("introduction label")),
)
BOOKLET = keep(
    "booklet_id section_ids",
    cover=keep(
        "date_label minutes minutes_basis status",
        publication=keep("id kind title year"),
        printed=keep("year_text level_number title score minutes english_booklet_title labels instructions"),
    ),
)
UNIT_FIELDS = keep(
    "provenance",
    sections=keep(
        "id part heading",
        items=keep("id type content stem options key", star=keep("status order star_position")),
    ),
    exam=keep("generation historical_level coverage"),
    layout=keep(
        sections={"*": keep("task booklet", notice_document=keep(members=keep("id")))},
        items={"*": ITEM_LAYOUT},
        booklets=BOOKLET,
        historical_booklets=BOOKLET,
    ),
    render_overrides=keep(
        inline_cloze_boxes={"*": keep("field", markers=keep("token label display_label question_id occurrences"))},
        underline_references={"*": keep(markers=keep("label text"))},
        embedded_documents={"*": keep("role title text")},
        heading_introductions={"*": keep("role text")},
        coalesced_cloze_labels={"*": keep("label")},
        question_groups=keep("items"),
    ),
)
PROVENANCE = keep(
    source_witness=keep("historical_level sitting"),
    publication_identity=keep("id title kind level year sitting unit attributed_base_identity"),
)
RUBY_FIELDS = keep(
    "projection_version unit_id release_id",
    annotations=keep("owner_id pointer start end base reading"),
)


def select(value, rule):
    """Project existing keys in source order and drop maps emptied by pruning."""
    if rule is None:
        return value
    if isinstance(value, list):
        return [select(row, rule) for row in value]
    result = {}
    for key, child in value.items():
        if key in rule or "*" in rule:
            child_rule = rule.get(key, rule.get("*"))
            selected = select(child, child_rule)
            if child_rule is None or selected != {}:
                result[key] = selected
    return result


def guide(level):
    legacy = next((old for old, target in OLD_LEVELS.items() if target == level), None)
    scope = f"Includes historical {legacy}." if legacy else f"{level} has no historical counterpart."
    return {
        "scope": f"{level} written vocabulary, grammar and reading. {scope} "
                 "Use exam.generation and exam.historical_level to distinguish eras.",
        "identity": "provenance.collection_class is base (some project-approved scan coverage), restored, "
                    "workbook or sample. provenance.publication_identity identifies the sitting or publication. "
                    "A practice_set is classified as workbook and contains every scored written question from "
                    "the workbook named in contains_publication plus extra questions outside that publication.",
        "uncertainty_index": "evidence_base groups papers for practice. The bases are 0 for an authenticated "
                             "edition, 100 for predominantly issuer-corroborated material, 500 for a user-approved "
                             "reference scan within its approved pages, and 1000 for Restored papers. "
                             "uncertainty_index adds uncapped points for documented source concerns such as "
                             "missing questions or blocks, including gaps later repaired in the editorial. "
                             "For Restored papers, principal_history.provenance_status "
                             "is unverified when the selected source’s provenance is unestablished, or "
                             "known_reconstruction when the audit found specific evidence that its content "
                             "was reconstructed, such as an instruction spliced in from another task. "
                             "Use the source evidence to qualify claims about original wording "
                             "or printing.",
        "coverage": "For whole-exam estimates, check the unit kind and exam.coverage. partial_available_written "
                    "indicates a known gap. whole_available_written covers all available written material. Use "
                    "the booklet time for the applicable sitting when present.",
        "text": "Search headings, stems, passage content and options in sections. Join base text across inline "
                "HTML, skip rt/rp and retain paragraph/table breaks. Count shared passages once. Cite unit and "
                "item IDs and distinguish tested words, examples, passages and distractors.",
        "answers": "Every scored question has a stem and a key, a one-based index into its options. On a sentence-composition "
                   "question, star.order gives option numbers in sentence order and star.star_position locates "
                   'the printed star. Worked examples use type="example" and can also have a key.',
        "ruby": "Inline ruby in sections records readings in the editorial source. restored_ruby at the end "
                "contains project-inferred readings. For original-print comparisons, use passages with adequate "
                "print evidence and distinguish tested targets. An unmarked word in a retype may have lost its ruby.",
        "ruby_offsets": "Resolve each pointer against its own unit_id. start is inclusive and end exclusive, in "
                        "Unicode code points. A plain string is indexed as stored. For HTML, decode entities, "
                        "omit rt/rp/script/style, and add one LF at p/div/li/tr/td/th/br/hr/h1–h4 boundaries "
                        "after existing non-LF text. The slice must equal base.",
        "figures": "PNG/JPEG images are embedded in HTML. Decode the Base64 after the data URL's comma to "
                   "inspect an image offline. Exclude image bytes from text searches and counts.",
        "online_source": ONLINE_SOURCE,
        "unit_prefix": "Use the portion of the original unit ID before the first underscore in the optional source link.",
    }


def read_json(path):
    return json.loads(path.read_bytes())


def level_for(exam):
    level = exam["historical_level"]
    if exam["generation"] == "modern-2010" and level in LEVELS:
        return level
    if exam["generation"] == "historical-1991-2009" and level in OLD_LEVELS:
        return OLD_LEVELS[level]
    raise ValueError(f"Unknown exam generation/level: {exam['generation']} / {level}")


def make_unit(source, assessment, publication, public):
    unit = {
        "schema_version": source["schema_version"],
        "unit": source["unit"],
        "online_source": ONLINE_SOURCE.format(unit=source["unit"], unit_prefix=source["unit"].split("_", 1)[0]),
        "uncertainty_index": assessment["index"],
        "evidence_base": assessment["evidence_base"],
    }
    if assessment["evidence_base"] == 1000:
        unit["principal_history"] = {"provenance_status": assessment["principal_history"]["provenance_status"]}
    unit.update(select(source, UNIT_FIELDS))
    provenance = select(source["provenance"], PROVENANCE)
    identity = provenance.setdefault("publication_identity", {})
    provenance["collection_class"] = public["class"]
    if publication and publication.get("relationship") == "contained_set":
        identity.setdefault("kind", "practice_set")
        identity["contains_publication"] = select(
            publication, keep("publication_id publication_year content_kind relationship title")
        )
    kind = identity.setdefault("kind", publication["content_kind"] if publication else "exam")
    if kind in ("exam", "sitting"):
        # Some editorials record their sitting only in the witness or the published index.
        sitting = provenance.get("source_witness", {}).get("sitting")
        identity.setdefault("sitting", sitting or select(assessment, keep("year month")))
    else:
        identity.setdefault("sitting", None)
    if public["class"] == "workbook":
        accepted = public["publication"]
        if (kind != accepted["kind"] or not publication
                or identity.get("contains_publication") != accepted.get("contains_publication")
                or identity.get("sitting") is not None or identity.get("year") != accepted["year"]):
            raise ValueError("Workbook identity differs from the accepted release")
    unit["provenance"] = provenance
    return unit


def restored_readings(unit, overlay, release_id):
    if (overlay["unit_id"] != unit["unit"] or overlay["release_id"] != release_id
            or overlay["overlay_schema_version"] != 2 or overlay["projection_version"] != PROJECTION_VERSION
            or overlay["binding"] != "current-editorial-fields-v1"):
        raise ValueError("Restored readings have the wrong owner, release or field binding")
    by_pointer = defaultdict(list)
    for row in overlay["annotations"]:
        if (row["origin"], row["basis"], row["decision"]) != ("project_rubi_restore", "inferred", "accepted"):
            raise ValueError(f"Unexpected restoration provenance at {row['pointer']}")
        by_pointer[row["pointer"]].append(row)
    if by_pointer:
        fields = {f["pointer"]: f for f in iter_fields(unit) if f["pointer"] in by_pointer}
        for pointer, rows in by_pointer.items():
            field = fields[pointer]
            projection = Projection(field["value"])
            binding = (field["owner"], field["section"], field["slot"], json_hash(field["value"]))
            previous_end = 0
            for row in sorted(rows, key=lambda r: r["start"]):
                if (row["owner_id"], row["section_id"], row["field"], row["field_sha256"]) != binding:
                    raise ValueError(f"Stale restoration binding at {pointer}")
                start, end = row["start"], row["end"]
                if (type(start) is not int or type(end) is not int or not previous_end <= start < end <= len(projection.text)
                        or projection.text[start:end] != row["base"] or projection.overlaps_ruby(start, end)):
                    raise ValueError(f"Invalid restoration span at {pointer} [{start}, {end})")
                previous_end = end
    return select(overlay, RUBY_FIELDS)


def formatted_json(value, depth=0, inline_at=None):
    """Use two spaces, with one layout record or restored annotation per line."""
    if depth == inline_at or not isinstance(value, (dict, list)) or not value:
        return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    if isinstance(value, dict):
        left, right = "{", "}"
        parts = []
        for key, child in value.items():
            stop = inline_at
            if key in ("layout", "render_overrides"):
                stop = depth + 3  # Their children are ID maps or lists of records.
            elif key == "annotations":
                stop = depth + 2
            parts.append(json.dumps(key, ensure_ascii=False) + ": " + formatted_json(child, depth + 1, stop))
    else:
        left, right = "[", "]"
        parts = [formatted_json(child, depth + 1, inline_at) for child in value]
    indent = "  " * depth
    newline = "\n" + indent + "  "
    return left + newline + ("," + newline).join(parts) + "\n" + indent + right


def build_exports(inputs):
    documents = {
        level: {
            "guide": guide(level),
            "format": f"astraJLPT Discord export v2 (editorial source schema {SOURCE_SCHEMA})",
            "level": level,
            "units": [],
            "restored_ruby": [],
        }
        for level in LEVELS
    }
    editorials = {}
    for path in sorted(inputs.glob("N[1-5]/*/editorial_*.json")):
        unit_id = path.parent.name
        if unit_id in editorials or path.name != f"editorial_{unit_id}.json":
            raise ValueError(f"Duplicate or misnamed editorial: {path}")
        editorials[unit_id] = path
    publications = {p["content_unit"]: p for p in read_json(inputs / "publication_registry.json")["entries"]}
    owners = read_snapshot()["owners"]
    index = read_json(inputs / "uncertainty_index.json")
    if index["method_version"] != 3:
        raise ValueError("The embedded uncertainty guide requires index method 3")
    # Its published entry order also orders the units and their sidecars inside each level.
    for assessment in index["entries"]:
        unit_id = assessment["unit"]
        try:
            path = editorials.pop(unit_id, None)
            if path is None:
                raise ValueError("Duplicate index entry or missing editorial")
            source = read_json(path)
            if source["unit"] != unit_id or source["schema_version"] != SOURCE_SCHEMA:
                raise ValueError("Mismatched unit ID or unsupported editorial schema")
            validate_answer_keys(unit_id, source)
            level = level_for(source["exam"])
            unit = make_unit(source, assessment, publications.get(unit_id), owners[unit_id]["public_output"])
            binding = source["provenance"]["ruby_overlay"]
            if binding["path"] != f"ruby_{unit_id}.json":
                raise ValueError(f"Unexpected sidecar path: {binding['path']}")
            ruby = restored_readings(unit, read_json(path.parent / binding["path"]), binding["release_id"])
            embed_corrected_figures(unit)
            documents[level]["units"].append(unit)
            documents[level]["restored_ruby"].append(ruby)
        except (KeyError, ValueError, IndexError, TypeError, OSError) as error:
            raise ValueError(f"{unit_id}: {error}") from error
    if editorials:
        raise ValueError("Editorials missing from uncertainty index: " + ", ".join(sorted(editorials)))
    exports = {}
    for level, document in documents.items():
        if not document["units"]:
            raise ValueError(f"No units for {level}")
        payload = (formatted_json(document) + "\n").encode("utf-8")
        if len(payload) > MAX_BYTES:
            raise ValueError(f"{level} exceeds the {MAX_BYTES:,}-byte limit ({len(payload):,} bytes)")
        exports[f"astraJLPT_{level}.json"] = payload
    return exports


def unexpected_files(directory, exports):
    return sorted(path.name for path in directory.glob("*.json") if path.name not in exports)


def check_exports(root=ROOT):
    """Return verifier failures without writing any exports."""
    directory = root / "ai-ready-json"
    try:
        exports = build_exports(root / "editorial-json")
        failures = [f"Unexpected ai-ready-json/{name}" for name in unexpected_files(directory, exports)]
        for name, payload in exports.items():
            path = directory / name
            if not path.is_file() or path.read_bytes() != payload:
                failures.append(f"Missing or stale ai-ready-json/{name}. Run python build_ai_ready_json.py")
        return failures
    except (KeyError, ValueError, OSError) as error:
        return [f"Cannot regenerate AI-ready JSON: {error}"]


def install_exports(directory, exports):
    extra = unexpected_files(directory, exports)
    if extra:
        raise ValueError("Unexpected JSON files in ai-ready-json/: " + ", ".join(extra))
    directory.mkdir(exist_ok=True)
    outputs = {directory / name: payload for name, payload in exports.items()}
    return [path.name for path in write_changed_files(outputs)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare with the installed bytes without writing")
    args = parser.parse_args()
    if args.check:
        failures = check_exports()
        if failures:
            print("\n".join(failures), file=sys.stderr)
            return 1
        print("All five AI-ready JSON files match editorial-json/.")
        return 0
    try:
        exports = build_exports(ROOT / "editorial-json")
        changed = install_exports(ROOT / "ai-ready-json", exports)
    except (KeyError, ValueError, OSError) as error:
        print(f"Cannot build AI-ready JSON: {error}", file=sys.stderr)
        return 1
    print(f"Updated {len(changed)} of {len(exports)} AI-ready JSON files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
