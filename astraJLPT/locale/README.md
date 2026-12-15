## workload and current state of translations

A complete translation requires both a short README in the project root and a `.json` file in this folder. You can help with either one. Indonesian README is reviewed, json is partially reviewed. Traditional Chinese README is partially reviewed. Vietnamese json is partially reviewed. the rest are pending, won't get installed to the website yet for now (im going on vacation until january byebyebyebye).

# Translating astraJLPT

Choose one feature in [en.json](en.json) and edit the corresponding values in your language file. A single correction is welcome. The site still displays English. These dictionaries are for translation and review.

| Language | File |
| --- | --- |
| Indonesian | [id.json](id.json) |
| Vietnamese | [vi.json](vi.json) |
| Simplified Chinese (Mainland China) | [zh-Hans.json](zh-Hans.json) |
| Traditional Chinese (Taiwan) | [zh-Hant.json](zh-Hant.json) |

The [review guide](REVIEW.md) suggests small groups of related messages and explains what the controls do. For the [root README](../../README.md), translate everything through the summary except the [paragraph for developers and auditors](../../README.md#developers-and-auditors).

## Working with the JSON

1. Use the **408 keys in `en.json`** as the translation template. For a new language, copy the keys you can translate into a UTF-8 JSON object. For an existing language, leave other contributors’ entries in place. An omitted key is fine in a partial translation. Avoid blank values, duplicate keys and comments.
2. Keep each placeholder exactly as written, including its braces and number of occurrences. Move it to suit your language. In `Q{first}–{last}`, both numbers come from the paper. Separate `One` and `Other` keys can have identical translations.
3. In export prompts and help, keep `{unit_name}` for the paper title. In `Prompt → { … }` and `{ … } → Prompt`, keep the arrow and the order of the two parts. Use `\n` for a line break and `\"` for a quotation mark inside a string.
4. Preserve astraJLPT, level identifiers, palette names, shortcuts, numbers, paths and Japanese exam text. In `paperNote.N4_2006`, both choices read `来年`. Keep those exact characters in every language.
5. Keep buttons short. Use the same name in a button, its help and its confirmation. Say what the action changes and which data it affects. Read screen-reader announcements aloud with real values.

## What to translate

| Keys | Where they appear |
| --- | --- |
| `catalog.*`, `coverage.*`, `paper.*` | Level selection, paper titles, document links, rubi hints and missing-question lists. |
| `paperNote.*` | Eight learner notices. Preserve the distinction between missing scored questions and missing examples. |
| `browser.*`, `settings.*`, `theme.*` | Saving, controls and appearance. The developer switch also reveals older papers. |
| `grade.*`, `practice.*`, `export.*` | Answering, timers, grading and LLM export. Translate the prompt and the first-try notice. Keep machine-readable export field names unchanged. |
| `reader.*`, `redirect.*` | Navigation, accessibility, status announcements and moved links. This includes the links that take learners to English review pages. |

The level-card artwork keeps the Japanese name `hanafuda` in every language. Translate the action on the card, such as `Choose {level}`.

The labels `rubi` and `%rubi` stay fixed. Translate the three explanations (`catalog.rubiHint`, `catalog.restoredHint`, `catalog.kanjiHint`). In `catalog.restored`, `reader.noRubi` and `reader.tabTitleNoRubi`, translate the surrounding words and keep `rubi` literal. Use the natural term for furigana in instructions.

## For maintainers

Each English message has one home. [en.json](en.json) defines which keys a translation may contain. [internal/english-only.json](internal/english-only.json) holds the other 48 entries, including the fixed labels, review interface, review counter and developer explanation. The [review builder](../../pdf-render/web-tools/review_ui.py) reads its two coverage notes from that file. Leave source quotations, editorial evidence and raw records in their original languages.

English is the fallback for missing translations when language selection is implemented. Keep internal keys out of every translation. Files under `astraJLPT/` are included in the website deployment, so keep private working copies elsewhere.

Run the [locale checks](../../pdf-render/tests/test_locale.py) from the repository root with `python -B pdf-render/tests/test_locale.py`. They check the dictionary split, duplicate keys, empty values, placeholders, protected text and review coverage notes.

## Per-paper accessibility work

The shared templates cover recurring labels such as “Table,” “Decision diagram” and “Printed spelling choice {question}-{option}.” Individual figures also have descriptions in an image’s `alt` attribute or in the `aria-label` of an element with `role="img"`. For the current release, the following readers contain figure-specific English or mixed-language labels beyond the shared templates. Open the corresponding file under [papers](../papers/) and match the figure to its question or passage.

| Paper ID prefix | Years | Examples to review |
|---|---|---|
| `N1_` | 1991, 1992, 1993, 1996, 1997, 1998, 1999 | Robot and block diagram, sleep and household charts, word-group diagrams, glossary illustrations and population maps. |
| `N2_` | 1992, 1993, 1996, 1997, 1998, 1999 | Sleep and household charts, clock faces, maps, purchases by age and diagrams used as answer choices. |
| `N3_` | 2007 | Four clock arrangements around a bed. |
| `N4_` | 1990, 1991, 2007, 2008 | Picture choices with mixed Japanese and English labels, train routes and the bakery illustration. |

Preserve the distinctions a sighted reader can see and leave the answer for the learner to work out. Some existing labels are asset identifiers such as `family-1`, or structured data such as `outer` and `inner` around Japanese words. Flag those for a useful description checked against the figure. Record the paper ID and the question, passage or option alongside the proposed wording so it can be matched to the right image. Several papers repeat an image, so check its use in each question.
