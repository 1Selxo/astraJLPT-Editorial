"""Regression checks for generated-file recovery, passage links and review evidence."""
import base64
import errno
import hashlib
import html
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT), str(ROOT / "pdf-render/web-tools")]
import generated_files
from practice_rankings import review_page
from review_json import json_text, normalize_review


class GeneratedOutputs(unittest.TestCase):
    def test_disk_full_restores_existing_files_and_removes_new_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first, new, last = (root / name for name in ("first", "new", "last"))
            first.write_bytes(b"original first")
            last.write_bytes(b"original last")
            identity = first.stat().st_ino
            outputs = {first: b"short", new: b"new", last: b"larger replacement"}
            write = generated_files._write_contents

            def disk_full(stream, data):
                if Path(stream.name) == last:
                    raise OSError(errno.ENOSPC, "disk full")
                write(stream, data)

            with patch.object(generated_files, "_write_contents", disk_full):
                with self.assertRaisesRegex(OSError, "disk full"):
                    generated_files.write_changed_files(outputs)
            self.assertEqual(set(root.iterdir()), {first, last})
            self.assertEqual(first.read_bytes(), b"original first")
            self.assertEqual(last.read_bytes(), b"original last")

            self.assertEqual(generated_files.write_changed_files(outputs), list(outputs))
            self.assertEqual({path: path.read_bytes() for path in outputs}, outputs)
            self.assertEqual(first.stat().st_ino, identity)
            self.assertEqual(generated_files.write_changed_files(outputs), [])

    def test_failed_restore_keeps_recoverable_bytes_and_continues_rollback(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first, last = root / "first", root / "last"
            first.write_bytes(b"unchanged after rollback")
            last.write_bytes(b"original last")
            write = generated_files._write_contents

            def persistent_error(stream, data):
                if Path(stream.name) == last:
                    if data == b"replacement":
                        stream.write(b"part")
                    raise OSError(errno.EIO, "persistent write failure")
                write(stream, data)

            with patch.object(generated_files, "_write_contents", persistent_error):
                with self.assertRaisesRegex(OSError, "Incomplete rollback") as error:
                    generated_files.write_changed_files({first: b"changed", last: b"replacement"})
            self.assertEqual(first.read_bytes(), b"unchanged after rollback")
            self.assertEqual(last.read_bytes(), b"partinal last")
            backup = root / ".last.recovery" / "original"
            self.assertEqual(backup.read_bytes(), b"original last")
            self.assertIn(str(backup), str(error.exception))
            self.assertEqual(set(root.iterdir()), {first, last, backup.parent})

    def test_ai_ready_build_rejects_an_invalid_answer_key(self):
        from build_ai_ready_json import SOURCE_SCHEMA, build_exports
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            paper = root / "N1/N1_test/editorial_N1_test.json"
            paper.parent.mkdir(parents=True)
            (root / "publication_registry.json").write_text('{"entries":[]}', encoding="utf-8")
            (root / "uncertainty_index.json").write_text(
                '{"method_version":3,"entries":[{"unit":"N1_test"}]}', encoding="utf-8")
            for key in [{}, {"key": None}, {"key": False}, {"key": 0}, {"key": 1.0}, {"key": "1"}, {"key": 3}, {"key": 5}]:
                with self.subTest(key=key):
                    question = {"id": "q1", "stem": "?", "options": ["a", "b"], **key}
                    paper.write_text(json.dumps({"schema_version": SOURCE_SCHEMA, "unit": "N1_test",
                                                 "sections": [{"items": [question]}]}), encoding="utf-8")
                    with self.assertRaisesRegex(ValueError, "N1_test/q1: invalid answer key"):
                        build_exports(root)

    def test_ship_diagram_matches_in_both_ai_exports(self):
        from llm_figures import FIGURES, SITE
        level = json.loads((ROOT / "ai-ready-json/astraJLPT_N1.json").read_bytes())
        paper = next(unit for unit in level["units"] if unit["unit"] == "N1_1994")
        passage = next(item["content"]["html"] for section in paper["sections"]
                       for item in section["items"] if item["id"] == "reading-b002")
        digest, path = FIGURES["N1_1994"]["reading-b002"]
        png = base64.b64decode(re.search(r'data:image/png;base64,([^"]+)', passage)[1], validate=True)
        self.assertEqual(png, (SITE / path).read_bytes())
        self.assertNotEqual(hashlib.sha256(png).hexdigest(), digest)
        self.assertIn("後甲板（こうかんぱん）", passage)
        clipboard = (SITE / "assets/questions/N1_1994.js").read_text("utf-8")
        self.assertIn("https://astrajlpt.github.io/astraJLPT-Editorial/" + path, clipboard)
        self.assertIn("後甲板（こうかんぱん）", clipboard)

    def test_installed_exports_keep_source_question_links(self):
        checked = set()
        for path in (ROOT / "ai-ready-json").glob("*.json"):
            for unit in json.loads(path.read_bytes())["units"]:
                uid = unit["unit"]
                source = ROOT / "editorial-json" / uid.split("_")[0] / uid / f"editorial_{uid}.json"
                self.assertEqual(unit["online_source"], "https://github.com/astraJLPT/astraJLPT-Editorial/blob/main/"
                                 + source.relative_to(ROOT).as_posix())
                layout = json.loads(source.read_bytes())["layout"]["items"]
                exported = unit["layout"]["items"]
                for item, fields in layout.items():
                    if group := fields.get("historical_context_keep"):
                        expected = {"questions": group["questions"]}
                        if query := group.get("query_for"):
                            expected["query_for"] = {"id": query["id"]}
                        self.assertEqual(exported[item]["historical_context_keep"], expected, (uid, item))
                        checked.add((uid, item))
                    graph = fields.get("historical_graph_after", {})
                    if "associated_question_ids" in graph:
                        self.assertEqual(exported[item]["historical_graph_after"]["associated_question_ids"],
                                         graph["associated_question_ids"], (uid, item))
                    if figure := fields.get("historical_figure_beside_question"):
                        self.assertEqual(exported[item]["historical_figure_beside_question"]["question_id"],
                                         figure["question_id"], (uid, item))
        self.assertIn(("N1_1991", "reading-b006"), checked)

    def test_review_json_normalization_is_confined_to_technical_text(self):
        value = {"html": '<ruby>読<rt>よ</rt></ruby> "別" & \' </pre><script> &quot; &#x27;',
                 "history": [None, True, 42]}
        pretty = json.dumps(value, ensure_ascii=False, indent=2)
        legacy = html.escape(pretty)
        current = json_text(value)
        self.assertEqual(current, html.escape(pretty, quote=False))
        self.assertEqual(html.unescape(current), pretty)
        self.assertNotIn("<", current)
        link = '<a href="../assets/illustrations/' + 'a'*20 + '.png">image SHA-256 ' + 'a'*64 + '</a>'

        def page(text):
            return ('<details><summary>Assessment evidence and original source scores</summary>'
                    f'<pre>{text}</pre></details>\r\n'
                    '<div class="review-record" id="case-&quot;source&quot;">'
                    f'<pre>{legacy}</pre><p>&#x27;</p>'
                    '<details><summary>Full published record · case-&quot;source&quot;</summary>'
                    f'<pre>{text.replace("別", link)}</pre></details></div>')

        self.assertEqual(normalize_review(page(legacy)), page(current))
        self.assertEqual(normalize_review(page(current)), page(current))
        with self.assertRaisesRegex(ValueError, 'Unexpected markup'):
            normalize_review(page(legacy).replace(link, '<span title="&quot;">a</span>'))
        with self.assertRaisesRegex(ValueError, 'Missing or unexpected'):
            normalize_review(page(legacy).replace('Full published record', 'Unrecognized'))
        with self.assertRaises(json.JSONDecodeError):
            normalize_review(page('broken'))

    def test_review_refreshes_evidence_with_an_unchanged_score(self):
        index = json.loads((ROOT / "editorial-json/uncertainty_index.json").read_bytes())
        for unit in ("N1_07_2010", "N1_set_2011_2012"):
            with self.subTest(unit=unit):
                row = next(entry for entry in index["entries"] if entry["unit"] == unit)
                markup = (ROOT / f"astraJLPT/reviews/{unit}.html").read_text("utf-8")
                row["evidence"].append({"citation": "Updated <source> & page"})
                row["principal_history"]["provenance_basis"] = "Corrected source description"
                updated = review_page(markup, row)
                heading = "<summary>Assessment evidence and original source scores</summary><pre>"
                history = updated.split(heading, 1)[1].split("</pre>", 1)[0]
                self.assertNotIn("<source>", history)
                self.assertNotIn("&quot;", history)
                stored = json.loads(html.unescape(history))
                expected = row.copy()
                if "legacy_unit" in expected:
                    expected["unit"] = expected.pop("legacy_unit")
                self.assertEqual(stored, expected)
                self.assertEqual(review_page(updated, row), updated)
