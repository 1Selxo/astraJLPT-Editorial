# Interface translation review

Pick one row below, read the messages together and suggest a change by key. Even a single button or warning is worth checking. See the [editing instructions](README.md#working-with-the-json) for placeholders and JSON formatting.

## Current drafts

All four drafts cover the 408 keys in [en.json](en.json). None has had a complete human review. The site still displays English, so translated layouts, keyboard navigation and screen-reader output remain untested.

| File | Review status |
| --- | --- |
| [id.json](id.json) | Indonesian AI draft, partially reviewed by the maintainer. Check that a whole paper and a single question are easy to distinguish. |
| [vi.json](vi.json) | Vietnamese contribution from [PR #2](https://github.com/astraJLPT/astraJLPT-Editorial/pull/2) combined with the local draft. The [second commit](https://github.com/astraJLPT/astraJLPT-Editorial/commit/b0562d65bce25281f5659d7034c1951e14098fe2) changed 20 values. All 18 in scope are preserved verbatim. The two remaining edits belong to English-only keys and remain available in the contribution. |
| [zh-Hans.json](zh-Hans.json) | Simplified Chinese AI draft. Check learner-facing wording and short controls. |
| [zh-Hant.json](zh-Hant.json) | Traditional Chinese AI draft for Taiwan. Check local terminology for settings, saving and the written sections. |

A necessary control or explanation may use an AI draft before a fluent speaker checks it. Prefer English for optional wording that still needs work. Prioritize actions that risk data loss, disclose answers or change how a learner understands a score.

## Choose a small task

| Feature | Read together | What to check |
| --- | --- | --- |
| Saving | `browser.saved`, `browser.saveOff`, `browser.forgetConfirm`, `browser.resetConfirm`, `settings.browser.*` | Saving is local to the browser. Forgetting deletes saved data and turns saving off. Resetting settings has a different scope. |
| Answers | `practice.unclickHelp`, `practice.clearConfirm`, `practice.autoSpoilHelp`, `practice.spoilAllHelp`, `practice.spoilConfirm` | Clearing one choice resets its first try. Clearing the paper removes answers and practice counts. Auto-spoil reveals a correct choice. Spoil all fills every correct answer. Keep the joke and the warning. |
| Grading | `grade.gradeNow`, `practice.timeUsedHelp`, `practice.realTimeHelp`, `practice.frozenExam`, `practice.partial` | Time used freezes once every question has been attempted. Grade now captures real time. Only available questions count toward a partial paper’s score. |
| Paper selection | `catalog.partial`, `coverage.officialOmission`, `coverage.missing*`, `paperNote.*` | A missing cover or example can make a paper partial. Some practice sets have extra questions absent from the official download. Keep the direction of that comparison and the question numbers. |
| Furigana | `catalog.rubiHint`, `catalog.restoredHint`, `catalog.kanjiHint`, `settings.reading.displayFurigana` | The first two counts are groups of readings. The percentage counts kanji occurrences covered by original or added readings. It excludes text in images and generated examples. |
| Export | `export.confirm*`, `export.unsaved`, `export.globalHelp`, `export.paperHelp` | Distinguish the website default, the saved starting prompt and temporary edits for one paper. |
| Accessibility | `reader.zoomValue*`, `settings.reading.autoValue`, `settings.reading.fitWidthValue`, `reader.printed*` | Try 125 for `{percent}` and A4 for `{layout}`. Check that the percentage is spoken once. Keep the image descriptions neutral. |

## Wording to keep consistent

| English | Indonesian | Vietnamese | Simplified Chinese | Traditional Chinese |
| --- | --- | --- | --- | --- |
| Grade now | Nilai sekarang | Chấm điểm ngay | 立即评分 | 立即評分 |
| Clear answers | Hapus jawaban | Xóa câu trả lời | 清除答案 | 清除答案 |
| Export to LLM | Ekspor ke LLM | Xuất sang LLM | 导出给 LLM | 匯出給 LLM |
| Official sample | Contoh resmi | Đề mẫu chính thức | 官方样题 | 官方樣題 |
| Principal source | Acuan utama | Nguồn đối chiếu chính | 主要参照来源 | 主要參照來源 |

A principal source is the document selected for comparison. Its selection alone does not establish authenticity. The uncertainty index helps order practice papers. It does not measure difficulty or error rate.

If you review the new workbook tooltip (`catalog.officialMirrorHint`), keep its informal tone and the promise that the link will point back to the JLPT site. Figure-specific accessibility descriptions are [tracked separately](README.md#per-paper-accessibility-work).
