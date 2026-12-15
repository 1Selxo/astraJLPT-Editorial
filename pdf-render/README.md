# Regenerating the accepted written editions

The authoritative inputs are in [editorial-json](../editorial-json/README.md). Each unit has one `editorial_<unit>.json` and its installed final `ruby_<unit>.json`. There is no second `preprocess/` copy. Current workbook IDs identify their publication year; expanded practice sets have explicit set IDs. [The versioned alias map](../editorial-json/unit_aliases.json) connects ten historical sitting-like IDs to these current identities.

All 203 release editorials use schema `4.1.0`, with separate modern and historical validation/presentation policies. The release omits legacy root `sources`, HTML import line numbers, unused question weights/categories, listening documents, redundant survey/review pointers, inspection receipts and repeated descriptive metadata. Answer explanations, exact question content, source ruby, final restoration sidecars, effective layouts, defaults and validated source/page facts remain. The local workspace's `preprocess` editorials are not migrated.

Active defaults and asset paths are relative to the repository root, such as `pdf-render/schema/N1/defaults.json` and `editorial-json/assets/...`. The ruby sidecar path remains relative to its editorial. `src/...` identifies the external source tree and can be retained when that tree is hosted separately; generating these editions uses the packaged rendering resources. `source-set:UNIT` is an explicitly reference-only identity for a frozen workbook source-set manifest, not a filesystem path. Its original hash and member identities remain in the accepted contract. Frozen research/audit records can retain original logical paths; the resource map supports those records without requiring a local `preprocess` directory.

STAR solutions are stored on scored questions in the editorial JSON; see [the STAR contract](../editorial-json/STAR.md). The web adapter reads those canonical records directly. The printed payload excludes solution metadata, so aggregate question-group/section typography bindings remain unchanged. STAR evidence separately binds the authored question ID, stem, ordered options and key, excluding the solution record itself and display-only ruby restoration.

Existing browser answer tokens remain in the installed HTML shells and are reused only after checking both the answer-token list hash and the accepted semantic question digest for that rendition. This preserves saved answers through metadata-only migration without storing a second question-token map. Later question or token changes require explicit review and refreshed reader bindings; harmless shell reserialization does not invalidate the tokens. The accepted contract's ruby release ID is unchanged because annotation contents and decisions are unchanged; `editorial_schema_version` separately identifies the v4 storage contract.

Use Python 3.14 and LuaLaTeX (LuaHBTeX 1.24.0 / TeX Live 2026 for the recorded comparison). Install the pinned Python dependencies in an environment outside versioned files:

```sh
python -m venv .venv
# Activate .venv using the command for your shell, then:
python -m pip install -r pdf-render/requirements.txt
python pdf-render/render.py --unit N4_workbook_2018 --variant both
```

Install a full TeX Live distribution with LuaTeX-ja, fontspec, lua-ul, tabularray, mdframed, tikz, TeX Gyre and the standard LaTeX packages. Add `lualatex` to PATH. Alternatively, set `ASTRAJLPT_LUALATEX` to your own executable path. The code discovers the checkout from `__file__` and sets its TeX resource root in the child process; no drive, username or working directory is assumed. Full pinned fonts are unpacked under `fonts/`, deduplicated by SHA-256. Their bytes and roles are unchanged. `fonts/manifest.json` records the exact files; inclusion does not establish new redistribution permissions.

```sh
python pdf-render/render.py --all --variant both --no-compile
python pdf-render/render.py --all --variant both
python pdf-render/install.py --all
```

The first command validates composition and native TeX emission for all 203 paired owners. The second compiles them. Regular PDFs go to `output/`; no-rubi PDFs go to `outputnorubi/`. Both directories, intermediate TeX, font caches and diagnostics are ignored. The published accepted PDFs remain under `../astraJLPT/assets/pdfs/` and `../astraJLPT/assets/pdfs-norubi/`; rendering does not replace them automatically. Listening is outside this package's rendering scope.

The last command checks all 406 build receipts, file sizes and SHA-256 hashes against the accepted installation. Run it in a clean copy after compiling both variants. A discrepancy needs review before any installation. The installed inventory, collection and reader metadata must agree with the reviewed PDFs. `python -B verify.py` checks those bindings even on a checkout without local builds.

`contracts/accepted-release.json` replaces the historical runtime dependence on handoff directories and parent release snapshots. It records the fully validated current roster, editorial and sidecar hashes, accepted annotation digests, public identities, exact source/page facts and typography digest transitions. The compositor still checks field hashes, task protection, overlaps, IDs, source ruby, layouts and image exceptions. The contract does not grant approval to new source material. Altered authoritative inputs require explicit review and a new contract; do not silence a failed hash check.

`contracts/source-references.json` distinguishes locally available principals from validation-only historical evidence. Some alternate scans and superseded research witnesses are not included. Their frozen hashes and accepted facts remain explicit. Actual rendering resources are local and hash-checked; a reference-only record is never opened as a substitute file. `contracts/resource-map.json` resolves old logical provenance IDs such as `preprocess/...` into the current package layout. It contains no workstation path. Active historical artwork has been retained under deliberate resource bindings rather than deleted because of its former directory name.

HTML is delivered as the verified static site. Its maintained shells, shared CSS, illustrations and font subsets are preserved. Native body projection code and source CSS/JavaScript are included in `web-tools/` and `web-src/`. To verify or refresh reader bodies against those existing shells:

```sh
python pdf-render/web-tools/rebuild.py --unit N4_workbook_2018
python pdf-render/web-tools/rebuild.py --unit N4_workbook_2018 --write
```

Omitting `--unit` checks all owners. Selected-unit rebuilding prepares and validates the entire batch in memory before `--write` installs changed files. Without `--write`, it reports the exact changed-file list and writes nothing. Checks compare authored text/ruby once, excluding generated visual duplicates, and preserve stable IDs and the accepted answer tokens. Installation restores prior bytes if a write fails.

### December 2026 written editions

Both December units use the current same-level defaults. The accepted contract binds an independent December rubi release, the selected Xianyu member and its written pages, each authored question and its answer, and the local companion outputs. Both principal PDFs are Restored sources in `additional-assets/principals/`. The practice catalogs link to them on GitHub. Review pages show their repository paths and page references.

From the repository root, regenerate the PDFs, install the hash-verified pairs, and reproduce the reader shells, review pages, catalogs and derived assets with the following commands.

```sh
python pdf-render/render.py --unit N1_12_2026 --unit N2_12_2026 --variant both
python pdf-render/install.py --unit N1_12_2026 --unit N2_12_2026 --write
python pdf-render/web-tools/first_reader.py --unit N1_12_2026 --unit N2_12_2026 --write
python pdf-render/web-tools/first_reader.py --unit N1_12_2026 --unit N2_12_2026 --check-fonts
python pdf-render/web-tools/rebuild.py --unit N1_12_2026 --unit N2_12_2026 --refresh-reviews
node pdf-render/web-tools/test_reader_runtime.cjs --note-reflow --unit N1_12_2026 --unit N2_12_2026
python build_ai_ready_json.py
python build_ai_ready_json.py --check
python verify.py
```

Run `install.py` and `first_reader.py` without `--write` to compare the regenerated outputs with the installation. The scoped font check rebuilds small WOFF2 supplements from the pinned native fonts and compares the character set, outlines, advances and installed bytes. The earlier editions retain their existing font profiles. The browser reflow check uses Playwright with Chromium and verifies the two rubi settings at desktop and phone widths.

Scoped rebuilding reuses installed shared CSS class identities and keeps new uncommon styles inline. It resolves font profiles from existing pinned font subsets, verifies selector glyph coverage, and never regenerates shared font binaries. It updates the selected readers and any required profile CSS only; application assets, practice data, catalogs, unrelated pages and historical evidence are not refreshed. Each unit has one HTML reader with a rubi display preference and links to both installed PDFs. Its metadata records their hashes in `release_sha256` and `norubi_pdf_sha256`.

Use `--refresh-reviews` only when the selected public case/difference registers also need refreshing. A full-site runtime/practice/style refresh requires the separate `--refresh-shared-assets --write` option and cannot be combined with `--unit`. This is maintenance of the packaged site, not a replay of historical release assembly.

Review disclosures display two-space JSON in HTML text nodes. The generator escapes `&`, `<` and `>` there and leaves quotation marks literal. Attribute and script escaping remain separate. Run `python -B pdf-render/web-tools/review_json.py --check` to check the installed reviews. Use `--write` to normalize old quote entities in the assessment and full published records only. This preserves installed historical identities, image links and surrounding markup. Refresh package hashes and size records after installation.

The November 2026 sample presentation repair uses sample-only selector typography and source-bound heading/section settings. Modern `heading_number_boxes` bindings are consumed by both native PDF and HTML rendering; historical numbering remains under its existing adapter. The two samples have unboxed cloze introductions and boxed 5/9 heading endpoints; N5 composition labels remain outside their frames and the Anna note uses the existing folded-corner frame. Canonical wording, answers, source ruby and restoration sidecars are unchanged.

Web fonts use WOFF2 with Brotli from `requirements.txt`. The WOFF2 conversion preserved glyph coverage; the optional page-based optimizer below trims selected derivatives. Full source programs remain unpacked in `fonts/`, including PDF-only Heros Bold and the Type 1 CMEX10 and LCIRCLE10 programs. `fonts/AMS-OFL.txt` accompanies those two AMS fonts. Their recorded hashes preserve the exact sources; TeX still needs its engine, metrics and packages, and continues resolving these Type 1 faces through its font map. Copying the programs does not replace that TeX configuration.

Font-profile identities use logical source hashes and collection indices, independently of the compressed filename. `contracts/resource-map.json` explicitly maps these logical identities to installed WOFF2 payloads, including the reviewed N2 2018 Kyoka source whose web subset is byte-identical to the shared Kyoka asset. Scoped rebuilding verifies the source and installed payload hashes and never guesses a replacement by family name. The full builder emits WOFF2 with a format-specific subset cache key while preserving source identities and deduplicating only identical derived payloads. When installing newly generated fonts, refresh their explicit bindings and package inventory after validation.

`web-tools/web_assets.py` provides `standalone_html(page, destination=None)` for optional offline reader exports. It embeds the installed stylesheets, WOFF2 fonts, scripts and illustrations by parsing resource attributes and replacing only their tag spans. Authored question markup, ruby, IDs and answer data are preserved. Export validation rejects unresolved rendering dependencies. Ordinary navigation to other readers, PDFs and reference material still requires those files or an internet connection; they are not embedded. Supplying a destination rebases local navigation without changing strings inside scripts.

All 25 paper web fonts can be trimmed with `python -B pdf-render/web-tools/font_subsets.py` (read-only report) and `--write` (validated installation). The optimizer retains the characters collected from every declaring page, its linked scripts and shared CSS, with all layout-feature closure enabled. It verifies retained outlines, advances, hint programs and line metrics, then updates only font files and their CSS/HTML cache hashes. The Roboto Mono UI font retains its complete installed character set for user input. All full fonts and installed PDFs remain intact. After content changes, regenerate the complete web font subsets first, then rerun this optimizer and browser checks; trimming an installed subset cannot restore glyphs previously removed. Refresh the package inventory after a validated installation. The global font generator remains the source of complete collection subsets.

Six shared faces also omit Han characters unused by their CSS roles. The browser still loads ordinary versioned WOFF2 files. After editing reader text, generated labels, review markup or CSS, run `python -B pdf-render/web-tools/shared_font_roles.py` from the repository root with Playwright available to Node. This checks the installed pages against the recorded omissions. Add `--baseline e52f31c7` to reproduce and compare the original six candidates using the pre-trim Git revision. When a removed character is needed, rebuild the affected faces from broader sources before publishing. Update the omissions and content hashes in `contracts/reader-font-roles.json` after checking the result. Only unchanged December documents use these omissions in supplement discovery. New or changed papers retain the conservative scan. Keep the extension-bearing profile filenames synchronized with the first 16 hex digits of their stylesheet hashes.

Run `node pdf-render/web-tools/test_font_performance.cjs` on an otherwise idle machine for the December N1 Chromium comparison. To select a different local revision and readers, append a commit hash and one or more unit IDs. The test reports median cold and cached times at three network and CPU settings, downloaded bytes and answer response time. Set `ASTRA_FONT_RUNS` to increase repetitions beyond three. A timing warning triggers an independent repeat of that profile with at least nine samples per build and the same limits. Failed fonts and increased font downloads fail without a retry.

The application normalizes the progress display before restoring preferences and attaching controls. Generated pages include the palette radios so Firefox can parse them with the reader; inserting all 187 into the finished reader causes a noticeable startup pause. Complete cached catalogs are retained, while empty or outdated catalogs are rebuilt from shared data. Palette previews still reuse the shared stylesheet, and the color editor remains shared. Saved first-try booleans are preserved; pending results are recorded when feedback appears. Paper records store bindings only for answered questions. Run `node pdf-render/web-tools/test_app_initialization.cjs` with Playwright available to Node to check current/cached shells, saved choices, manual grading, palette search and spacing, and text-size controls at desktop/mobile widths. Both this test and `test_reader_runtime.cjs` support `ASTRA_ENGINE=firefox` or the default `chromium`; `ASTRA_BROWSER` can select an executable for that engine. The tests use isolated browser profiles and in-memory fixtures without writing repository files.

Runtime maintenance uses `rebuild.install_runtime_assets()` and `rebuild.refresh_asset_versions()` without regenerating paper bodies or fonts. The refresh installs the level-label fallbacks and PNG derivatives. `additional-assets/boar-original.png` preserves the full original. The footer uses a 264 × 176 PNG at 66 × 44 CSS pixels, and the favicon is separate. `test_timer_ui.cjs` checks the timer lifecycle and `test_reader_runtime.cjs` checks browser resizing and saved progress. Set `ASTRA_LAYOUT_BASELINE` to a local Git commit when comparing reader geometry with an earlier runtime.

The packaging verification record is in `contracts/package-validation.json`. At the earlier schema-v4 migration, comparison with the saved v3 baseline covered all 201 units: 402 native bodies, all authored covers, 402 HTML bodies, navigation, answer tokens, and rendering assets. Ten regenerated PDFs covered modern restored, workbook 2012, workbook 2018, early historical, and reconstructed historical-cover cases, both editions. All 266 sampled pages preserved extracted text, dimensions, and exact 96 dpi RGB pixels. Six regenerated PDFs were byte-identical; the workbook files had equivalent content with different PDF object serialization after font deduplication. That migration left the installed PDFs and website bytes unchanged.

Run `node pdf-render/web-tools/test_reader_runtime.cjs --note-reflow` for the focused reader regressions. Use `--note-reflow-corpus` to check all 203 papers at 1280 px Original/100%, 375 px Standard/Auto and 320 px Compact/200%, with rubi shown and hidden. Set `ASTRA_ENGINE` to `chromium`, `firefox` or `webkit`. These checks include page overflow, clipped text, printed note boundaries and painted collisions around historical circles. At 320 px they also check that short word groups and quotation marks stay together and that the two memo colons follow their labels. Run `--reader-fit` in each engine to compare the 気概 and これほど paragraphs against commit `326b0f72` at 1024, 1280, 1440 and 1920 px with Standard spacing and both sizing controls on Auto. Run `--vertical-notes` to check the two historical vertical circles and compare ordinary vertical notes with `f18ed014`. The enlarged park notice is also checked at 768 px with 200% text.

The reflow checks also measure partially clipped glyphs, answer blanks, scanned spelling choices, overlapping pairs of answers, narrow dialogue and document columns, and detached definition colons. The desktop fit check delays the spelling scans in `N5_workbook_2012` until after the first layout, then checks the same choices through a phone resize and a return to desktop. Scrolling tables retain their own viewport. Runtime fallbacks release individual indents and grid tracks without changing the passage line spacing.

## PDF line spacing

The first LuaLaTeX pass measures reference labels and raised text on adjacent, justified lines. The renderer compares their facing font outlines with a 0.5 PDF point clearance. An isolated note or two annotations at unrelated positions keep the ordinary baseline distance. For a circled reference competing with furigana in the 23.11 pt setting, the local preset is 27 pt. Greater measured needs round up to the next quarter point. Glossary conflicts keep the native reserve. Explicit clearance and other authored dimensions take precedence. The renderer keeps the reference attached to the first cluster and preserves the placement of the reading over its base.

The next pass applies the resulting interline gaps. If a reduction pulls text across a page boundary, rendering restores individual reserves and checks the printed pages again. An unresolved change stops assembly for review. Inspect the affected unit's work directory for `clearance.tsv` (measured glyphs), `clearance-targets.tsv` (applied pitches) and `clearance-pages.tsv` (printed reserves). The installed PDF comparison also checks the final pages after cover and booklet assembly.

The regular N2 2006 edition was published with seven measured spacing reductions. Its original unadjusted pass has a different break between physical pages 11 and 12. For this rendition the renderer requires the approved body after spacing has stabilized. The `clearance_body_sha256` value in the accepted release hashes the concatenated binary SHA-256 digests of the 26 uncompressed body page streams in order. This checks the text and drawing commands without depending on temporary PDF container IDs. The installer still checks the entire assembled PDF against its accepted hash.

Historical brackets follow the first and last baselines of the enclosed text. Stepped exercises, dialogue openings and vertical insets have their own spacing rules. Run `python -B -m unittest discover -s pdf-render/tests -p test_line_clearance.py` to check the policy and the published examples.

Closing-brace choice groups in the HTML reader retain the ordinary answer indent inside their scroll viewport, including space for the answer-cell border. Opening-brace groups retain their source-bound shared-phrase placement. Run `node pdf-render/web-tools/test_reader_runtime.cjs --braces` to check all 29 groups at desktop, phone and enlarged-text sizes, with rubi shown and hidden. `--llm-settings` checks that disabling Export to LLM hides its subordinate settings while preserving saved preferences and unsaved prompts.

### Example answer boxes

Modern examples center the visible れい and （例） together, using the ink center for the printed typeface. This keeps the reading gap and the four bubbles fixed. Historical N3 examples use their own reading gap. The tall historical N4 rows (answer baseline over two em) move （れい） and all four bubbles by the same amount, centering the group while preserving the relative baseline. The shorter N4 rows keep their original placement. Each adjustment preserves the cell dimensions used by the table. Check the installed examples in both editions with `python -B -m unittest discover -s pdf-render/tests -p test_example_cells.py`.

## Publication ID migration

The later ID migration preserves all 402 installed PDF byte streams and the content of all 402 reader bodies. It compares native body and cover TeX for both renditions of the ten renamed units. Active editorial/sidecar paths, schemas, layout owner bindings, collection metadata, and accepted contracts use the new IDs. Eight workbook PDF filenames retain their already-correct publication names, such as `N4_2018.workbook.pdf`; the two expanded-set PDF filenames use their new set IDs. No printed content is relabelled by this migration.

The supported renderer and HTML-check commands accept either current IDs or the ten legacy aliases. Era dispatch and historical applicability checks resolve the original identity where needed to preserve accepted rendering. Frozen source manifests, source observations, research decisions, historical audit entries, annotation IDs, and public case/difference IDs remain historical. New fixlog entries are appended to each unit’s JSONL ledger under the editorial record contract. The intermediate body PDF’s legacy identifier metadata is preserved; the accepted final PDF title still comes from its public-output contract.

Reader URLs use current unit IDs. Aliases in `papers/` and `reviews/` redirect with their query strings and fragments. The separate `papers-norubi/` HTML URLs have been retired. The page-data `storage_unit` preserves the old browser key for renamed readers, and existing answer tokens are unchanged. The shared application uses that key before falling back to `paper.unit`. This preserves local progress on the same browser/origin; it does not transfer storage between origins.

### Workbook classification and downloads

The current 203 units comprise 68 Base, 10 Workbook, 120 Restored and 5 Sample units. Eight standalone editions use the workbook cover and evidence base 0. The N1 and N3 expanded sets keep their `practice_set` identity, untimed covers and evidence base 100. Each contains the full scored written portion of the corresponding 2012 workbook. The registry and frozen mappings establish which questions belong to that publication.

Both the renderer and the site now use `N1_set_2011_2012.workbook.pdf` and `N1_set_2011_2012.workbook.norubi.pdf`, with the same convention for N3. Direct links to the earlier PDF filenames need updating. The resource map resolves historical file references within the package. Reader URLs, storage keys and answer bindings are unchanged.

The filename migration preserved the original PDF bytes. A later collection-wide audit applied the grammar frame fix from `483cf304` to earlier PDFs, including page 11 of N1 and page 12 of N3. The white background now prints before the left border so it cannot obscure the line at reduced zoom.

The temporary [Official Download mirror](../additional-assets/OfficialDownloads/) is separate from the principal sources. To switch back to the JLPT catalogue, set `MIRROR_WORKBOOKS = False` in [source_links.py](web-tools/source_links.py) and run `python -B pdf-render/web-tools/practice_pages.py --workbook-links`. This refreshes the workbook links on levels, readers and multi-part sources without rebuilding bodies or shared assets. Refresh the package records and run `python -B verify.py` after either switch.

### Sample timing and local upgrades

The five 2009 samples default to 63, 56, 48, 44 and 30 minutes from N1 through N5. [Sample timer records](web-src/sample-timers.json) keep each approved limit, character counts and source revision. N1 and N2 use the counts from `b7eda990`. N3 through N5 retain their counts from `c56230c4`. Each timed booklet uses the sample count divided by the median of its three reference counts. Multiply by the booklet allowance, sum the estimates and round once to the nearest minute.

Run `python -B pdf-render/web-tools/practice_pages.py --estimate-sample-timers` to compare today's markup with those limits without writing files. Changes in the representation of glossary labels and blanks affect the counts. Review the inputs and minutes together before revising an allowance. Ordinary reader generation checks the recorded inputs and preserves the published estimates.

For an upgrade from `c9e92944`, keep the same browser profile and origin. Existing N1 and N2 sample timers keep their saved limits, including the previous defaults of 62 and 55 minutes. Choose **use exam limit** to adopt the new allowance while keeping elapsed time. **Reset timer** clears elapsed time and keeps the current limit.

A running timer includes time away even when hidden. A completed paper keeps its displayed time frozen while real elapsed time can continue. Test the upgrade with `node pdf-render/web-tools/test_reader_runtime.cjs --upgrade` in a Git checkout containing that commit. The test uses isolated browser storage and checks saved answers, reading position, preferences and timer state.
