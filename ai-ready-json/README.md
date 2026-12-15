# Ask an LLM about the JLPT papers

download the file for your level and attach it to your LLM. Each file contains the written vocabulary, grammar, and reading material for that level and is small enough to share on Discord.

[N1](astraJLPT_N1.json) · [N2](astraJLPT_N2.json) · [N3](astraJLPT_N3.json) · [N4](astraJLPT_N4.json) · [N5](astraJLPT_N5.json)

You can attach your Anki word list and ask which words recur across N2 papers, look up a kanji and its furigana, or ask how much time a reading speed of 13,000 moji per hour leaves for answering N1 questions. Ask for the unit and item IDs so you can find the examples yourself.

## Which papers are included?

The files identify exam sittings, workbooks, samples, and expanded practice sets. Some papers have gaps. Use `exam.generation`, `exam.historical_level`, and `exam.coverage` to choose the papers that fit your question.

`provenance.collection_class` follows the [accepted release](../pdf-render/contracts/accepted-release.json) for every unit. The ten Workbooks include eight direct editions with `provenance.publication_identity.kind` set to `workbook` and two expanded sets with kind `practice_set`. For those sets, `provenance.publication_identity.contains_publication` identifies the official 2012 workbook. All its scored written questions are included. The extra questions have separate evidence.

Older papers are grouped by the level people are likely to study for. 1級 is in N1, 2級 in N2, 3級 in N4, and 4級 in N5. N3 contains modern material only. Each paper keeps its original unit ID. For example, `N3_2008` is an old 3級 paper in the N4 download. Its source is still under [editorial-json/N3/N3_2008/](../editorial-json/N3/N3_2008/).

## How to read the files

The guide at the top explains the fields. Each entry in `units` keeps the editorial's section and item order, original IDs, text and HTML, answer choices, and keys. Tables, underlines, images, and links between passages and questions stay with their original records. Each paper’s `online_source` opens its current editorial on GitHub. The full editorials also carry answer explanations, rendering details, and supporting evidence. [Editorial JSON guide](../editorial-json/README.md)

Inline ruby records a reading present in the editorial source. The separate `restored_ruby` array at the end contains readings inferred by rubi-restore. Each entry points to a specific occurrence in its unit. A retyped source can lose furigana, so an unmarked word can leave the original printing uncertain. The unit's `evidence_base` and `uncertainty_index` come from the project's published assessment. [Assessment method](../editorial-json/audit-method/assessment-methods.md)

Word frequencies, kanji counts, character totals, and reading-time estimates are calculated when you ask. You can choose which papers, passages, worked examples, and answer choices count toward your answer.

## Regenerating the files

Run these commands from the repository root.

```sh
python build_ai_ready_json.py
python build_ai_ready_json.py --check
```

The generator reads the per-unit editorials, their installed ruby sidecars, the publication registry, and the current uncertainty index under `editorial-json/`. It checks the accepted release snapshot in `pdf-render/contracts/` for the public classification. It embeds the reader’s corrected study illustrations where applicable. It follows the index's entry order within each level and uses the same UTF-8 formatting for all five downloads. Each file has a 20,000,000-byte limit.

After editing `editorial-json/`, run the generator and commit any changed exports with the source changes. `--check` compares the installed files byte for byte with a fresh build. For a package release, refresh the changed source and export entries in the [package inventory](../pdf-render/contracts/package-files.json). The full `python verify.py` checks both regeneration and the inventory.
