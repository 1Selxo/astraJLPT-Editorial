# Translating astraJLPT

Start with [en.json](en.json). Copy it into this folder as `id.json` for Indonesian, `zh.json` for Chinese, or `vi.json` for Vietnamese. Use `zh-Hans.json` if the translation is specifically for Simplified Chinese. These files are for translation work. The website currently displays English.

## Voice and accuracy

- **User-facing text keeps a friendly default tone.** Use the words you would use to help someone practise on their phone. Keep buttons short. When a message asks the reader to confirm an action, say what it will do. Use the same name for a setting in its button, help text and confirmation.
- **Developer-facing text and technical explanations can keep their AI-written wording.** A clear, accurate explanation can stay as written. If it gets a detail wrong, flag the English key and suggest the smallest correction that makes it accurate. This keeps a fix available to every language.
- **Developer evidence stays in its original language.** Translate the review interface, including headings, filters, status labels and confidence labels. Preserve the records those controls display, including source quotations, alternatives, editorial rationales, uncertainty assessments, filenames, hashes and raw JSON. Keep the English values of `review.paperNote.N1_2002` and `review.paperNote.N3_2000` when copying the template. They are developer coverage notes. The eight `paperNote.*` messages are reader notices and belong in each translation.

## Working with the JSON

1. Edit the string values. Keep every key exactly once, including separate entries that happen to use the same English words. Save as UTF-8 JSON. Keep questions for the maintainer outside the JSON file.
2. Keep each named placeholder, including its spelling, braces and number of occurrences. Move it to wherever your language needs it. For example, in `Q{first}–{last}` both numbers are supplied by the paper. In `{month} {year}`, the month comes from the July or December entry. The `One` and `Other` entries can have identical translations if your language uses the same form.
3. In the LLM prompt and its help text, keep the literal token `{unit_name}`. The website replaces it with the paper title. The braces around the ellipsis in `Prompt → { … }` show where the JSON goes. Keep those braces, arrows and the direction of the example. Use `\n` for an intentional line break and `\"` for a double quote inside a string.
4. Keep `astraJLPT`, JLPT level identifiers, paper IDs, palette names and Japanese exam content intact. Preserve question numbers, counts, scores, paths and keyboard shortcuts. For reader notices that quote Japanese choices, retain the Japanese exactly.

## Where a string appears

| Keys | Where to look |
|---|---|
| `catalog.*`, `coverage.*`, `paper.*` | Level cards, paper titles, dates and missing-question lists. Historical 1級–4級 use their original labels. |
| `browser.*`, `settings.*`, `theme.*` | Saving, appearance and controls in Settings. Some short strings are labels for assistive technology. |
| `grade.*`, `practice.*`, `export.*` | Answer behaviour, timers, the **Grade now** report and LLM export. `export.firstTryNotRecorded` is a sentence inside the copied export. Machine-readable export field names keep their original spelling. |
| `reader.*` | Paper controls, tab titles, announcements and accessibility descriptions. Read announcements aloud once. For `reader.zoomValue*`, `{percent}` is the number alone and `{layout}` is the translated “screen layout” or the paper size A4. |
| `redirect.*` | Old paper and review links. The final sentence contains a clickable link to the current unit. |
| `review.*` | Developer review pages. The shared interface is translatable. The two evidence notes listed above stay in English. |

## Per-paper accessibility work

The shared templates cover recurring labels such as “Table,” “Decision diagram” and “Printed spelling choice {question}-{option}.” Individual figures also have descriptions in an image’s `alt` attribute or in the `aria-label` of an element with `role="img"`. For the current release, the following readers contain figure-specific English or mixed-language labels beyond the shared templates. Open the corresponding file under [papers](../papers/) and match the figure to its question or passage.

| Paper ID prefix | Years | Examples to review |
|---|---|---|
| `N1_` | 1991, 1992, 1993, 1996, 1997, 1998, 1999 | Robot and block diagram, sleep and household charts, word-group diagrams, glossary illustrations and population maps. |
| `N2_` | 1992, 1993, 1996, 1997, 1998, 1999 | Sleep and household charts, clock faces, maps, purchases by age and diagrams used as answer choices. |
| `N3_` | 2007 | Four clock arrangements around a bed. |
| `N4_` | 1990, 1991, 2007, 2008 | Picture choices with mixed Japanese and English labels, train routes and the bakery illustration. |

Preserve the distinctions a sighted reader can see and leave the answer for the learner to work out. Some existing labels are asset identifiers such as `family-1`, or structured data such as `outer` and `inner` around Japanese words. Flag those for a useful description checked against the figure. Record the paper ID and the question, passage or option alongside the proposed wording so it can be matched to the right image. Several papers repeat an image, so check its use in each question.

## Before handing off a translation

Check that the file parses as JSON, has the same keys as `en.json`, and preserves the placeholders in each corresponding value. Check short labels at phone width and read destructive confirmations in context. Flag an ambiguous source string by its key.

For maintainers, the English file in this folder and `gitignored_docs/locale_dev/en.json` are byte-identical copies. Update them together. `en_old.json` is the frozen baseline, and the older review workbook predates the finalized key set.
