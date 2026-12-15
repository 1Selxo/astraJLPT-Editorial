# Official JLPT workbook downloads

This temporary mirror keeps the written materials available while the [official JLPT workbook catalogue](https://www.jlpt.jp/samples/sampleindex.html) is unavailable. Each level folder under [2012](2012/) and [2018](2018/) contains the issuer’s original vocabulary, grammar and reading questions, blank answer sheet and answer key. The files retain their original names and bytes, checked against the archived catalogue downloads.

The N1 and N3 practice sets include every scored written question in their respective 2012 workbooks. The extra questions appear in the Editorial editions. Principal sources are linked separately.

When the catalogue returns, set `MIRROR_WORKBOOKS` to `False` in [source_links.py](../../pdf-render/web-tools/source_links.py) and run `python -B pdf-render/web-tools/practice_pages.py --workbook-links` from the repository root. This restores the catalogue links and removes the temporary tooltip. Refresh the package records and verify the release before publishing.
