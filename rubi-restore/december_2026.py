"""Generate, review and replay the two December 2026 restoration overlays.

generate and parity require the separately maintained original rubi-restore
research directory (--research). Replay uses the packaged model, donor cells,
numeric candidate projections, and the signed-off per-occurrence decisions.
"""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
RESEARCH = ROOT / "rubi-restore"
PASS4 = RESEARCH / "runs/ruby4-20261106"
MODEL = RESEARCH / "runs/ruby3-20261105/presence-model.json.gz"
STAGE = ROOT / "gitignored_docs/dec26-work/rubi"
RELEASE = "rubi-december-20261210-v1"
UNITS = ("N1_12_2026", "N2_12_2026")
sys.path[:0] = [str(RESEARCH / "tools"), str(ROOT / "pdf-render/tools")]
from ruby_core import KANJI_RE, Projection, file_hash, json_hash
from ruby2_scope import iter_current, masked, protect, provisional_slots


def read(path):
    payload = path.read_bytes()
    return json.loads(gzip.decompress(payload) if path.suffix == ".gz" else payload)


def write(path, value):
    compact = path.suffix == ".gz"
    payload = (json.dumps(value, ensure_ascii=False, indent=None if compact else 2,
                          separators=(",", ":") if compact else None, allow_nan=False) + "\n").encode()
    if compact:
        payload = gzip.compress(payload, compresslevel=9, mtime=0)
    if path.is_file() and path.read_bytes() == payload:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".partial")
    tmp.write_bytes(payload)
    tmp.replace(path)


def paths(unit):
    public = ROOT / "editorial-json" / unit[:2] / unit
    private = ROOT / "editorial-json/private" / unit[:2] / unit
    return (public / f"editorial_{unit}.json", private / f"rubi_candidates_{unit}.json.gz",
            private / f"rubi_review_{unit}.json", private / f"rubi_coverage_{unit}.json",
            public / f"ruby_{unit}.json")


def binding(path):
    return {"path": path.relative_to(ROOT).as_posix(), "sha256": file_hash(path)}


def original(folder):
    # The two research passes each have a sibling common.py. Load pass 3 in
    # its own original import context before loading the packaged pass-4 code.
    sys.path[:0] = [str(folder / "runs/ruby3-20261105"), str(folder / "tools"), str(folder / "vendor")]
    import ranking
    import model3
    from ruby2_features import ResearchResources
    observations, _, _ = ranking.prior()
    resources = ResearchResources()
    del sys.modules["common"]
    return ranking, model3, resources, observations


def policy():
    sys.path.insert(0, str(PASS4))
    import allowances
    import simulate_selection
    import candidate_policy
    import candidate_policy_v3
    import frequency_policy
    import rank_candidates
    return allowances, simulate_selection, candidate_policy, candidate_policy_v3, frequency_policy, rank_candidates


def opportunities(document, resources, cases, metadata):
    from ruby2_numbers import reading_check
    from ruby2_context import semantic_reading

    blocks = provisional_slots(document, list(cases.values()), [])
    rows = []
    for field in iter_current(document):
        projection = Projection(field["value"])
        text = projection.text
        for token in resources.tokens(text, field["level"]):
            groups, alignment = resources.groups(token)
            for start, end, reading in groups or ():
                a, b = token["start"] + start, token["start"] + end
                base = text[a:b]
                if not KANJI_RE.search(base) or not re.fullmatch("[ぁ-ゖー]+", reading):
                    continue
                number = reading_check(text, a, b)
                chosen = number["expected_span_reading"] if number and number["state"] == "checked" else reading
                guard = number["rule"] if number and number["state"] == "abstain" else (
                    None if number and number["state"] == "checked" else token.get("reading_guard"))
                inline = re.match(r"[（(]\s*" + re.escape(reading) + r"\s*[）)]", text[b:])
                guard = guard or ("tokenizer_oov" if token["oov"] else None) or ("inline_reading" if inline else None)
                semantic = semantic_reading(text, a, b, field["role"], field["task"])
                if semantic:
                    if semantic["state"] == "checked":
                        chosen = semantic["reading"]
                    elif semantic["state"] == "abstain":
                        guard = semantic["rule"]
                if not guard and "人名" in token["pos"]:
                    guard = "unverified_personal_name"
                if not guard and "地名" in token["pos"] and not token.get("unique_dictionary_place_reading") and token.get("reading_rule") not in ("ordinary_country_name", "standard_mount_fuji"):
                    guard = "unverified_place_name"
                features = resources.features(token, base, chosen, field["level"], field["task"], field["role"], field["part"])
                families = resources.families(token, base, chosen, field, metadata, alignment, features)
                families["core"] += [min(3, text[:a].count(base)), min(3, text[b:].count(base)), min(3, len(text) / 120)]
                rows.append({**{key: value for key, value in field.items() if key != "value"},
                             "hash": json_hash(field["value"]), "a": a, "b": b, "base": base, "rd": chosen,
                             "alignment": alignment, "guard": guard, "uncertain": masked(field, blocks),
                             "duplicate": False, "features": families, "orig": field["original_level"]})
    return rows


def case_paths(editorial):
    for prefix in ("unresolved_cases", "principal_differences"):
        yield editorial.with_name(editorial.name.replace("editorial", prefix)).with_suffix(".jsonl")


def case_records(editorial):
    result = {}
    for path in case_paths(editorial):
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if line.strip():
                row = json.loads(line)
                result[row.get("case_id") or row["difference_id"]] = row
    return result


def case_bindings(editorial, doc):
    owners = {f["owner"] for f in iter_current(doc)}
    refs = []
    for path in case_paths(editorial):
        records = [json.loads(line) for line in path.read_text("utf-8-sig").splitlines() if line.strip()]
        used = [r for r in records if r.get("item_id") in owners]
        refs.append({**binding(path), "written_case_records_sha256": json_hash(used)})
    return refs


def occurrence_scopes(unit, fields, cases):
    path = paths(unit)[1].with_name(f"rubi_scopes_{unit}.json")
    if not path.exists():
        return {}, []
    scopes = defaultdict(list)
    for rule in read(path)["fields"]:
        field, proj, _ = fields[rule["pointer"]]
        assert rule["owner"] == field["owner"] and rule["field_sha256"] == json_hash(field["value"])
        for key, digest in rule["cases"].items():
            assert json_hash(cases[key]) == digest
        for a, b, literal in rule["risk_spans"]:
            assert a < b and proj.text[a:b] == literal
        scopes[rule["pointer"]].append(rule)
    return scopes, [binding(path)]


def census(document, rows, allowances):
    cells, stats, source = {}, {}, []
    positions = {}
    for section in document["sections"]:
        sid = section["id"]
        task = document["layout"]["sections"][sid]["task"]
        stats[sid] = dict(unit=document["unit"], section=sid, level=document["exam"]["historical_level"],
                          era=document["exam"]["generation"], year=2026, public_class="restored",
                          lineage="december-2026-" + document["unit"][:2], part=section["part"],
                          task=task, family=allowances.family(task), kanji=0, source_covered=0, source_groups=0,
                          current_inferred_covered=0, current_inferred_groups=0)
        cells[sid] = defaultdict(lambda: [0, 0, 0])
    for row in rows:
        for position in range(row["a"], row["b"]):
            positions.setdefault((row["pointer"], position), row["cell"])
    for field in iter_current(document):
        proj = Projection(field["value"])
        ptr, sid = field["pointer"], field["section"]
        source_positions = {i for g in proj.ruby for i in range(g["start"], g["end"])}
        starts = {g["start"] for g in proj.ruby}
        stats[sid]["source_groups"] += len(proj.ruby)
        for group in proj.ruby:
            source.append({"pointer": ptr, "field_sha256": json_hash(field["value"]), **group})
        role = field["role"]
        cellrole = (role if role in ("heading", "example") else "passage" if role in ("passage", "notice", "table")
                    else "choice" if role == "option" else "stem")
        for pos, char in enumerate(proj.text):
            if not KANJI_RE.fullmatch(char):
                continue
            cell = positions.get((ptr, pos), "|".join([field["task"], cellrole, "U", "U"]))
            v = cells[sid][cell]
            v[0] += 1
            v[1] += pos in source_positions
            v[2] += pos in starts
            stats[sid]["kanji"] += 1
            stats[sid]["source_covered"] += pos in source_positions
    return cells, list(stats.values()), source


def allocation(document, rows, allowances):
    unit = document["unit"]
    cells, stats, source = census(document, rows, allowances)
    historical = read(PASS4 / "coverage/before-sections.json.gz")
    donors = [r for r in historical if r["level"] == unit[:2] and r["era"] == document["exam"]["generation"]
              and r["public_class"] in ("base", "workbook", "sample") and r["unit"] != "N2_07_2018"]
    ids = {r["unit"] for r in donors}
    inputs = {u: rec for u, rec in read(PASS4 / "coverage/cells.json.gz").items() if u in ids}
    inputs[unit] = cells
    ranges = []
    result = allowances.forecast(inputs, donors + stats, True, ranges)
    sections = [r for r in result if r["unit"] == unit]
    paper, = allowances.allocate(sections)
    aliases = read(ROOT / "editorial-json/unit_aliases.json")["aliases"]
    return {"paper": paper, "sections": sections, "source_ruby": source,
            "paper_range": next(r for r in ranges if r["unit"] == unit),
            "donor_current_ids": {u: aliases.get(u, u) for u in sorted(ids)}}


def generate(document, cases, engine, modules, lineage):
    ranking, model3, resources, observations = engine
    allowances, selection, base_policy, eligibility, frequency_policy, rank = modules
    from reading_resources import dictionary, tokenizer
    unit = document["unit"]
    metadata = {"year": 2026, "month": int(unit[3:5]), "original_level": unit[:2],
                "family": "modern_sitting", "content_kind": "modern"}
    rows = opportunities(document, resources, cases, metadata)
    fields, roles = model3.fieldmap(document)
    scopes, _ = occurrence_scopes(unit, fields, cases) if unit in UNITS else ({}, [])
    model3.ctx = lambda _: (fields, roles)
    # The original tool resolves a page only via a unique source registration.
    # An unregistered December location deliberately yields no page comparison.
    model3.annotate(rows)
    scorer = read(MODEL)
    scores = ranking.fm.scored(rows, scorer)
    vectors = ranking.fm.design(rows, scorer["families"]).tolist()
    pairs, _, _ = rank.frequencies()
    lookup = frequency_policy.make_lookup(dictionary.Dictionary().tokenizer(), tokenizer, pairs)
    base_policy.cases = lambda _: cases
    output = []
    for row, value, vector in zip(rows, scores, vectors):
        ptr, base, reading = row["pointer"], row["base"], row["rd"]
        field, proj, _ = fields[ptr]
        exact = [v for v in observations[(row["orig"], base, reading)]
                 if v[0] != lineage and (v[2], v[3]) == (row["task"], row["role"])]
        pos = sorted({(v[0], v[1]) for v in exact if v[-1]})
        neg = sorted({(v[0], v[1]) for v in exact if not v[-1]})
        npos, nneg = len({v[0] for v in pos}), len({v[0] for v in neg})
        score = round(min(1, max(0, float(value) + .04 * (npos - nneg) / (2 + npos + nneg))), 10)
        # Later historical supplements target specific old unit/field hashes.
        # Their narrowed disputes and retired names have no December bindings.
        removed = set()
        for scope in scopes.get(ptr, []):
            if not any(row["a"] < b and row["b"] > a for a, b, _ in scope["risk_spans"]):
                removed.update(scope["cases"])
        remaining = [k for k in row["uncertain"] if k not in removed]
        guard, _ = eligibility.review_eligibility({**row, "uncertain": remaining}, field, proj)
        attrs = {k: row[k] for k in ("unit", "section", "owner", "role", "task", "slot", "pointer", "hash", "a", "b", "base", "rd")}
        identity = selection.identity(row)
        if unit in UNITS:
            identity = "rr26-" + identity.removeprefix("rr4-")
        output.append({**attrs, "id": identity, "rank_score": score, "vector": vector,
                       "analogy_positive": pos, "analogy_negative": neg, "cell": allowances.cell(row),
                       "earlier_source_gloss": row["features"]["priorgloss"], "alignment": row["alignment"],
                       "dictionary_reading_count": row["features"]["dictionary_names"][1],
                       "review_guard": guard, "case_ids": row["uncertain"],
                       "outside_bound_case_spans": sorted(removed.intersection(row["uncertain"])), "starting_id": None,
                       "frequency": lookup(row, proj) if not guard else {"state": "not_evaluated"}})
    return output


def scores_match(rows):
    import numpy as np
    from scipy.special import expit
    model = read(MODEL)
    x = np.clip((np.asarray([r["vector"] for r in rows], dtype=float) - model["mu"]) / model["scale"], -8, 8)
    coef = np.asarray(model["coef"])
    for r, p in zip(rows, expit(coef[0] + x @ coef[1:])):
        positive, negative = (len({v[0] for v in r[k]}) for k in ("analogy_positive", "analogy_negative"))
        value = round(min(1, max(0, float(p) + .04 * (positive - negative) / (2 + positive + negative))), 10)
        if value != r["rank_score"]:
            raise ValueError("Changed candidate score " + r["id"])


def make_candidates(unit, folder, engine, modules):
    editorial, dest, *_ = paths(unit)
    doc = read(editorial)
    control = parity(unit[:2] + "_07_2026", folder, engine, modules)
    cases = case_records(editorial)
    rows = generate(doc, cases, engine, modules, "december-2026-" + unit[:2])
    scores_match(rows)
    provenance = [MODEL, PASS4 / "coverage/before-sections.json.gz", PASS4 / "coverage/cells.json.gz",
                  PASS4 / "allowances.py", PASS4 / "frequency_policy.py", PASS4 / "simulate_selection.py",
                  ROOT / "rubi-restore/data/frequency/2026-10-09/bccwj_suw/BCCWJ_frequencylist_suw_ver1_1.zip"]
    original_inputs = ["tools/reading_resources.py", "tools/ruby2_features.py", "tools/ruby2_numbers.py",
                       "tools/ruby2_context.py", "runs/ruby2-20261105/study_inputs.py",
                       "runs/ruby2-20261105/fit_models.py", "runs/ruby3-20261105/model3.py",
                       "runs/ruby3-20261105/ranking.py", "runs/ruby2-20261105/development-printed-observations.json",
                       "runs/ruby2-20261105/final-printed-observations.json",
                       "runs/ruby2-20261105/legacy-witnesses/verified-final.json",
                       "data/kanji/2026-10-09/kanjigrid_kuuube/jlpt_level.json",
                       "data/lexical/2026-10-09/jmdict_furigana/JmdictFurigana.json.zip",
                       "data/lexical/2026-10-09/jmdict_furigana/JmnedictFurigana.json.zip",
                       "vendor/sudachidict_core/resources/system.dic"]
    write(dest, {"unit": unit, "release": RELEASE, "model_sources": [binding(p) for p in provenance],
                 "editorial_case_sources": case_bindings(editorial, doc) +
                 occurrence_scopes(unit, engine[1].fieldmap(doc)[0], cases)[1],
                 "generation_parity": control,
                 "research_sources": [{"path": p, "sha256": file_hash(folder / p)} for p in original_inputs],
                 "field_hashes": {f["pointer"]: json_hash(f["value"]) for f in iter_current(doc)},
                 "allocation": allocation(doc, rows, modules[0]), "rows": rows})
    print(unit, len(rows), "candidates", flush=True)


def parity(unit, folder, engine, modules):
    ranking = engine[0]
    freeze = ranking.J(ranking.AUD / "editorial-freeze.json")
    owner = next(o for o in freeze["owners"] if o["unit"] == unit)
    with zipfile.ZipFile(ranking.AUD / "editorial-freeze.zip") as archive:
        raw = archive.read("objects/" + owner["editorial_sha256"])
    if hashlib.sha256(raw).hexdigest() != owner["editorial_sha256"]:
        raise ValueError("Historical editorial input changed")
    doc = json.loads(raw)
    registered = read(folder / "runs/ruby2-20261105/partitions-v3.json")["assignments"][unit]
    rows = generate(doc, {}, engine, modules, registered["lineage_id"])
    frozen = PASS4 / "ranked-v6" / (unit + ".jsonl.gz")
    frozen_bytes = frozen.read_bytes()
    features = read(RESEARCH / "datasets/features" / (unit + ".json.gz"))
    assert features["ranked_sha256"] == hashlib.sha256(frozen_bytes).hexdigest()
    expected = {modules[1].identity(r): (r, vec) for r, vec in zip(
        (json.loads(line) for line in gzip.decompress(frozen_bytes).splitlines()), features["vectors"], strict=True)}
    assert len(rows) == len(expected)
    frequency_checks = 0
    for row in rows:
        previous, vec = expected[row["id"]]
        assert row["rank_score"] == previous["rank_score"] and row["vector"] == vec, (row["id"], row["base"])
        assert all(len({e[0] for e in row["analogy_" + sign]}) == previous["analogy_" + sign + "_lineages"]
                   for sign in ("positive", "negative"))
        if not row["review_guard"] and not previous["review_guard"]:
            assert json.loads(json.dumps(row["frequency"])) == previous["frequency"], row["id"]
            frequency_checks += 1
    historic_sections = {r["section"]: r for r in read(PASS4 / "coverage/with-grid-sections.json.gz") if r["unit"] == unit}
    historical_paper = next(r for r in read(PASS4 / "coverage/with-grid-papers.json.gz") if r["unit"] == unit)
    result = allocation(doc, rows, modules[0])
    sections = result["sections"]
    for section in sections:
        before = historic_sections[section["section"]]
        for key in ("source_covered", "source_groups", "kanji", "donors", "expected_covered", "weighted_cell_support"):
            assert section[key] == before[key], (unit, section["section"], key)
        section["current_covered"] = section["source_covered"] + before["current_inferred_covered"]
    paper, = modules[0].allocate(sections)
    assert paper == historical_paper
    assert all(s["additional_allowance"] == historic_sections[s["section"]]["additional_allowance"] for s in sections)
    record = {"owner": unit, "editorial_sha256": owner["editorial_sha256"], "ranked": binding(frozen),
              "all_candidate_identities_feature_vectors_and_adjusted_scores_matched": len(rows),
              "exact_frequency_lookups_matched_on_shared_eligible_rows": frequency_checks,
              "matched_section_coverage_forecasts_and_allowances": len(sections),
              "historical_paper_additional_allowance_reproduced": paper["additional_allowance"],
              "scope": "Historical implementation compatibility check on July 2026. December is generated separately."}
    write(STAGE / ("parity-" + unit + ".json"), record)
    print(unit, len(rows), "historical candidate identities, 58-column vectors and scores matched", flush=True)
    return record


def context(document, row):
    sections = document["sections"]
    ptr = row["pointer"].split("/")
    item = sections[int(ptr[2])]["items"][int(ptr[4])]
    values = [item.get("stem", item.get("content", "")), *item.get("options", [])]
    return [Projection(value).text for value in values]


def check_candidates(doc, rows, fields, cases, selection):
    projected = {p: (f, Projection(f["value"]), 0) for p, f in fields.items()}
    scopes, _ = occurrence_scopes(doc["unit"], projected, cases)
    blocks = provisional_slots(doc, list(cases.values()), [])
    for r in rows:
        field, proj, _ = projected[r["pointer"]]
        assert all(field[k] == r[k] for k in ("task", "role", "section", "owner", "slot", "unit"))
        assert r["hash"] == json_hash(field["value"]) and proj.text[r["a"]:r["b"]] == r["base"]
        assert r["id"] == "rr26-" + selection.identity(r).removeprefix("rr4-")
        assert r["case_ids"] == masked(field, blocks)
        outside = set()
        for scope in scopes.get(r["pointer"], []):
            if not any(r["a"] < b and r["b"] > a for a, b, _ in scope["risk_spans"]):
                outside.update(scope["cases"])
        assert r["outside_bound_case_spans"] == sorted(outside.intersection(r["case_ids"]))
        unresolved = [k for k in r["case_ids"] if k not in outside and cases[k].get("disposition") != "supported_repair"]
        safety = protect(field, proj, r["a"], r["b"])
        if safety:
            assert r["review_guard"] == "protected:" + safety, r["id"]
        if unresolved or proj.overlaps_ruby(r["a"], r["b"]) or field["role"] in ("heading", "example"):
            assert r["review_guard"], r["id"]


def selection_state(unit, modules):
    editorial, queue_path, reviews_path, _, _ = paths(unit)
    doc, queue = read(editorial), read(queue_path)
    fields = {f["pointer"]: f for f in iter_current(doc)}
    assert queue["field_hashes"] == {ptr: json_hash(f["value"]) for ptr, f in fields.items()}
    for ref in queue["model_sources"] + queue["editorial_case_sources"] + [queue["generation_parity"]["ranked"]]:
        assert file_hash(ROOT / ref["path"]) == ref["sha256"], ref
    rows = queue["rows"]
    check_candidates(doc, rows, fields, case_records(editorial), modules[1])
    scores_match(rows)
    allocation_record = allocation(doc, rows, modules[0])
    assert allocation_record == queue["allocation"]
    decisions = read(reviews_path) if reviews_path.exists() else {"unit": unit, "decisions": []}
    reviews = {r["id"]: r for r in decisions["decisions"]}
    ids = {r["id"]: r for r in rows}
    assert len(ids) == len(rows) and len(reviews) == len(decisions["decisions"])
    for rid, verdict in reviews.items():
        row = ids[rid]
        assert verdict["binding"] == [row[k] for k in ("pointer", "hash", "a", "b", "base", "rd")]
        assert verdict["initial"] in ("suitable", "reject")
        assert verdict["reread"] in ("suitable", "reject") and verdict["reason"].strip() and verdict["reread_reason"].strip()
    eligible = [r for r in rows if r["id"] not in reviews or reviews[r["id"]]["reread"] == "suitable"]
    selected, gaps, skipped = modules[1].select(eligible, allocation_record["sections"], allocation_record["paper"], [], True)
    return doc, fields, queue, decisions, reviews, selected, gaps, skipped


def rebind_admin_cases(unit):
    editorial, qfile, *_ = paths(unit)
    doc, queue = read(editorial), read(qfile)
    assert queue["field_hashes"] == {f["pointer"]: json_hash(f["value"]) for f in iter_current(doc)}
    revised = {r["path"]: r for r in case_bindings(editorial, doc)}
    for ref in queue["editorial_case_sources"]:
        new = revised.get(ref["path"])
        if new is not None:
            if new["written_case_records_sha256"] != ref["written_case_records_sha256"]:
                raise ValueError("Written case record changed. Regenerate the candidate queue.")
            ref.update(new)
        elif file_hash(ROOT / ref["path"]) != ref["sha256"]:
            raise ValueError("Occurrence scope changed. Regenerate the candidate queue.")
    write(qfile, queue)


def output(unit, modules, mode):
    editorial, queue_path, review_path, coverage_path, overlay_path = paths(unit)
    doc, fields, queue, decisions, reviews, selected, gaps, skipped = selection_state(unit, modules)
    rows = queue["rows"]
    repeats = defaultdict(list)
    for row in rows:
        repeats[row["base"], row["rd"]].append(row["id"])
    if mode == "packet":
        packets = []
        for n, row in enumerate(selected, 1):
            if row["id"] in reviews:
                continue
            ptr, a, b = row["pointer"], row["a"], row["b"]
            text = Projection(fields[ptr]["value"]).text
            occurrences = repeats[row["base"], row["rd"]]
            packets.append({"order": n, "id": row["id"], "owner": row["owner"], "slot": row["slot"],
                            "score": row["rank_score"], "base": row["base"], "reading": row["rd"],
                            "excerpt": text[max(0, a-38):a] + "【" + text[a:b] + "】" + text[b:b+38],
                            "same_spelling_reading_occurrence": [occurrences.index(row["id"]) + 1, len(occurrences)],
                            "full_item": context(doc, row)})
        write(STAGE / f"packet-{unit}.json", packets)
        for i, r in enumerate(packets, 1):
            print(i, r["id"], r["owner"], r["slot"], r["base"] + "/" + r["reading"],
                  r["same_spelling_reading_occurrence"], r["excerpt"].replace("\n", " "))
        return
    source_audit = decisions["source_ruby_review"]
    assert file_hash(ROOT / source_audit["path"]) == source_audit["sha256"], "Changed original-page ruby audit"
    inspected = read(ROOT / source_audit["path"])
    assert inspected["unit"] == unit
    assert inspected.get("source_groups", inspected.get("observed_source_body_groups")) == len(queue["allocation"]["source_ruby"])
    assert all(r["id"] in reviews and reviews[r["id"]]["reread"] == "suitable" for r in selected)
    assert decisions["unit"] == unit and decisions["release"] == RELEASE
    assert {r["id"] for r in selected} == {r["id"] for r in reviews.values() if r["reread"] == "suitable"}
    annotations, used = [], defaultdict(set)
    for row in selected:
        ptr, a, b = row["pointer"], row["a"], row["b"]
        field = fields[ptr]
        proj = Projection(field["value"])
        assert not row["review_guard"] and not protect(field, proj, a, b) and not proj.overlaps_ruby(a, b)
        assert proj.text[a:b] == row["base"] and not used[ptr].intersection(range(a, b))
        proj.raw_span(a, b)
        used[ptr].update(range(a, b))
        annotations.append({"annotation_id": row["id"], "section_id": row["section"], "owner_id": row["owner"],
                            "field": row["slot"], "pointer": ptr, "field_sha256": row["hash"], "start": a,
                            "end": b, "base": row["base"], "reading": row["rd"], "origin": "project_rubi_restore",
                            "basis": "inferred", "decision": "accepted", "acceptance_route": "ranked_allowance_and_occurrence_review",
                            "rule": "same_level_observed_print_model_with_bound_context_review",
                            "model_score": row["rank_score"], "score_is_calibrated_probability": False,
                            "release_id": RELEASE, "review_record_id": RELEASE + ":" + row["id"]})
    field_order = {p: n for n, p in enumerate(fields)}
    annotations.sort(key=lambda a: (field_order[a["pointer"]], a["start"]))
    overlay = {"overlay_schema_version": 2, "projection_version": "html-base-codepoints-v1", "unit_id": unit,
               "release_id": RELEASE, "processing_status": "context_reviewed_inferred_ruby",
               "binding": "current-editorial-fields-v1", "annotations": annotations}
    alloc = queue["allocation"]
    sections = []
    for section in alloc["sections"]:
        sid = section["section"]
        choices = [r for r in selected if r["section"] == sid]
        sections.append({"section": sid, "part": section["part"], "task": section["task"], "kanji": section["kanji"],
                         "source_groups": section["source_groups"], "source_covered_kanji": section["source_covered"],
                         "expected_covered_kanji": section["expected_covered"], "additional_allowance": section["additional_allowance"],
                         "added_groups": len(choices), "added_covered_kanji": sum(r["covered_kanji"] for r in choices),
                         "unused_allowance": gaps[sid]})
    assert all(s["additional_allowance"] == s["added_covered_kanji"] + s["unused_allowance"] for s in sections)
    coverage = {"unit": unit, "release": RELEASE, "model": "priorgloss 58-column frozen scorer; fresh candidate projections",
                "candidate_count": len(rows), "reviewed_occurrences": len(reviews),
                "rejected_occurrences": sum(r["reread"] == "reject" for r in reviews.values()),
                "screening_counts": dict(sorted(Counter(r["review_guard"] or "review_eligible" for r in rows).items())),
                "selection_skips_after_context_review": dict(skipped), "source_ruby_review": source_audit,
                "source_ruby_occurrences": alloc["source_ruby"], "same_level_reference_owners": alloc["donor_current_ids"],
                "candidates": binding(queue_path), "decisions": binding(review_path),
                "paper": alloc["paper"], "paper_range": alloc["paper_range"], "sections": sections,
                "totals": {name: sum(r[name] for r in sections) for name in ("kanji", "source_groups", "source_covered_kanji",
                           "additional_allowance", "added_groups", "added_covered_kanji", "unused_allowance")}}
    if mode == "install":
        write(coverage_path, coverage)
        write(overlay_path, overlay)
    else:
        assert read(coverage_path) == coverage and read(overlay_path) == overlay
    print(unit, json.dumps(coverage["totals"], ensure_ascii=False), flush=True)


def main():
    if not __debug__:
        raise SystemExit("Run without Python optimization so all evidence checks execute.")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("generate", "packet", "install", "verify", "parity", "rebind-admin"))
    parser.add_argument("units", nargs="*", choices=(*UNITS, "N1_07_2026", "N2_07_2026"))
    parser.add_argument("--research", type=Path, default=ROOT.parent / "rubi-restore")
    args = parser.parse_args()
    units = args.units or (("N1_07_2026", "N2_07_2026") if args.action == "parity" else UNITS)
    if args.action == "parity" and any(u in UNITS for u in units):
        parser.error("Parity uses the two July 2026 historical controls.")
    if args.action != "parity" and any(u not in UNITS for u in units):
        parser.error("Only December 2026 restoration outputs may be written.")
    folder = args.research.resolve()
    engine = original(folder) if args.action in ("generate", "parity") else None
    modules = policy()
    for unit in units:
        if args.action == "parity":
            parity(unit, folder, engine, modules)
        elif args.action == "generate":
            make_candidates(unit, folder, engine, modules)
        elif args.action == "rebind-admin":
            rebind_admin_cases(unit)
            output(unit, modules, "install")
        else:
            output(unit, modules, args.action)


if __name__ == "__main__":
    main()
