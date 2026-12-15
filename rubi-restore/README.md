# Rubi-restore

Rubi-restore was developed using ruby observed in approved scans, workbooks, and samples. It estimates a target amount of ruby for each section, ranks possible annotations, and adds suitable readings after checking their context. Existing ruby counts toward those targets, and some sections remain below target when suitable additions run out.

I gave the agent a collection of datasets—JLPT kanji grids, school levels, Jōyō kanji, Jiten frequency lists, BCCWJ frequency lists, and more—and asked it to investigate what correlated with the observed ruby, with minimal steering. I also suggested hypotheses: separating vocabulary, grammar, and reading; treating （注） notes differently; and expecting less ruby on later occurrences of the same word. The research tested those ideas rather than assuming they were all true.

I don’t claim the restored ruby matches the actual JLPT 100%. The aim is to provide roughly comparable reading help and bring the difficulty closer to the original. That is a practical aim, not a measured claim of equal difficulty. The paper reader has a **Settings → Paper → rubi** control. Selecting **hide** also selects the no-rubi PDF download.

The [research history](RESEARCH.md) explains what survived and what failed. In brief:

- **Retained:** the observed-print ranking model, section and paper coverage allowances, context-sensitive source-gloss features, protected-task checks, and occurrence-by-occurrence reading review.
- **Rejected:** a universal second-occurrence penalty, a blanket note bonus/reserve, broad frequency additions without consistent selection benefit, and the earlier strict score gates as the final expansion policy.
- **Limited role:** frequency breaks exact score ties; notes remain useful diagnostics; school and dictionary resources inform research and candidate interpretation without becoming universal JLPT rules.

See [SOURCES.md](SOURCES.md) for considered, tested, retained, and packaged resources, with upstream downloads. Early accuracy figures belong to their particular research passes, not the final release as a whole.

## Replaying the frozen release

The delivered annotations are the final `ruby_<unit>.json` files in [editorial-json](../editorial-json/README.md); this directory does not contain a second installed copy. This package preserves the frozen scorer, adopted policy code, final decisions, exact replay inputs, and selected research datasets, without the superseded experiment trees.

Install the renderer requirements plus the research requirements, then run:

```sh
python -m pip install -r rubi-restore/requirements.txt
python rubi-restore/replay.py
```

The replay checks the frozen data hashes, reproduces all 321,988 candidate scores across the original 201 owners, reruns the allowance and contextual selection, and validates those owners’ installed sidecars. It reproduces 12,815 new selections plus 719 retained starting annotations (13,534 groups). The November presentation repair added two, bringing that snapshot to 13,536. Later instruction work added 80 groups, and the original 201 owners now have 13,616 installed annotations.

Ranking uses the frozen feature order, centered/scaled inputs clipped to [-8, 8], and a logistic score `sigmoid(intercept + X · coefficients)`. The feature projection preserves the exact numeric inputs and their binding to each ranked row. Print analogy adjusts the score by `0.04 × (positive_lineages − negative_lineages) / (2 + positive_lineages + negative_lineages)`, clipped to [0, 1] and rounded to ten decimal places. These are ranking scores, not calibrated probabilities that a reading was printed at a particular occurrence.

Candidates are considered by descending score. Frequency is only an exact-score tie-break: matched corpus counts sort before unavailable counts, with lower matched counts first; stable owner/pointer/span/reading keys settle remaining ties. This does not override score order.

Allowances count covered kanji, not annotation groups. The adopted allocation uses half-up rounding of the total covered-kanji target, subtracts existing union coverage and reconciles positive section deficits proportionally by largest remainder, with section-ID ties. Selection skips overlapping candidates and whole spans that exceed either section or paper allowance. Rejections do not transfer allowance between sections.

Contextual review checks reading, attachment and task safety. The final ledger retains both the initial judgment and a separate final reread, reasons and exact field/span bindings. It does not claim independent human evaluation. Rejected readings are not silently edited: corrections have new identities and explicit score/replay reconciliation. The replay uses those frozen judgments; it does not generate new judgments or grant permission to alter current annotations.

`datasets/manifest.json` lists every included research payload and its checksums. `datasets/features/` contains the compact lossless scoring inputs in the exact ranked-file order. Frozen ranked queues, policy versions, allocations, corrections, final context ledger, decisions and coverage records remain under their research run IDs. Large final records use deterministic gzip; `replay.py` reads them directly. Old path strings inside those records are provenance identifiers, not dependencies on another workstation. Historical acquisition and full training experiments are not the regeneration entry point; the supported offline entry point is `replay.py`.

## December 2026 N1 and N2

The December release `rubi-december-20261210-v1` generated fresh candidate spans from the two December editorials. The source auditors found zero written-question ruby groups in the surviving principal and gallery pages. Their private receipts record the examined pages and coverage limits. The regular N2 cover also carries its family’s reading of 欄. The counts below cover written questions.

| Unit | Candidates scored | Occurrences reviewed | Restored groups | Kanji covered | Kanji allowance |
| --- | ---: | ---: | ---: | ---: | ---: |
| N1 December 2026 | 2,952 | 41 | 40 | 70 | 73 |
| N2 December 2026 | 2,287 | 129 | 127 | 212 | 226 |

The scorer uses the historical 58-column model. A print analogy requires an observed occurrence with the same original level, base, proposed reading, task and field role. Section forecasts use approved same-era, same-level donors with lineage weighting. The restricted July 2018 N2 paper remains excluded from full-paper estimation. The remaining allowances were in the two usage sections, where the lexical prompts and alternative example sentences are protected.

The private unit records preserve all candidate vectors, original print-observation identifiers, exact frequency tie inputs, scoped editorial uncertainties, bound occurrence reviews and section coverage. The same reviewer checked each selected occurrence twice, including repeated words. Candidates disputed during review left their section allowance available to the next whole eligible span. [N1 records](../editorial-json/private/N1/N1_12_2026/) · [N2 records](../editorial-json/private/N2/N2_12_2026/)

Run the portable check from the repository root. It recomputes the December scores, allowances and selections from the packaged inputs and checks the two installed overlays.

```sh
python rubi-restore/december_2026.py verify
```

To regenerate candidates from the underlying Japanese dictionary and original observed-print data, supply the original research directory with its tools, datasets, Sudachi vendor directory and sibling archival preprocess evidence. The generator first compares the corresponding July 2026 paper against its archived candidate identities, feature vectors, adjusted scores, exact frequency lookups and allocation. The `packet` command shows selections that still require a bound contextual decision. The `install` command checks the source-inspection receipt and the completed reviews for all selected occurrences before writing the overlays.

```sh
python rubi-restore/december_2026.py generate --research "../rubi-restore"
python rubi-restore/december_2026.py packet
python rubi-restore/december_2026.py install
python rubi-restore/december_2026.py verify
```

If a public case register changes only its unit-level administrative records, `python rubi-restore/december_2026.py rebind-admin` refreshes its file receipt and replays the decisions. The command checks that every written-owner case record, field projection and occurrence scope still matches.

## Identity and output contracts

The frozen model’s retained families are `core`, `era`, `modern_jlpt`, and `priorgloss`. Its 58 numeric input columns and coefficients are preserved, not refitted during replay. The candidate scorer predicts placement rank; dictionary matching and contextual review address whether a proposed reading and span make sense. Neither stage proves what was printed at an unrecovered occurrence.

Historical queues and ledgers retain the old sitting-like IDs. Join them to current workbook/set IDs through [unit_aliases.json](../editorial-json/unit_aliases.json). The installed sidecars use current `unit_id` values while preserving every annotation ID, reading, span, and evidence record. Replay validates the frozen decisions and then the current installed sidecars against the accepted release contract.

Source ruby remains in the editorial and inferred ruby in the sidecar. The no-rubi PDF strips textual ruby during rendering. The HTML reader can hide those readings in place. The explicitly accepted original-image exceptions remain documented in [the raster policy](../pdf-render/config/norubi-raster-assets.json); some images retain their original printed ruby. This does not alter the regular edition’s source or inferred annotations.
