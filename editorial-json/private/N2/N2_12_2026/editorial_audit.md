# December 2026 N2 written editorial audit

**Disposition** — audited with residual uncertainty, 10 December 2026. The December set supports 71 scored written questions, 284 choices and 14 supporting blocks in 14 sections. Q1–30 test vocabulary, Q31–51 grammar and Q52–71 reading. All scored numbers have one Japanese-context answer. The source history remains unverified.

## Principal, comparison and coverage

The principal is the 29-page Xianyu reproduction **2026年12月日语N2真题.pdf**, SHA-256 `822fdf03d7b335296f0cf33c1147755f77db80c5118c6cfd744dac12e5107cdd`. The front occupies physical page 1 and all 28 remaining pages contain the written questions. It retains the complete Q47 stem, a much cleaner Japanese reading than the alternate typesetting, a coherent question sequence and a full contest notice. It displays answers within the text and provides no authenticated chain of custody. Its printed face guided transcription. Its embedded OCR and the independent Windows OCR were finding aids.

The source inventory records exact original paths, sizes and hashes for all 42 supplied N2 files. The alternate **2026年12月日语N2真题清晰.pdf**, SHA-256 `f5c15d4318c1ffb505e50ffe4ffbc93d8488498020286c6835a8cc0f0e068845`, carries the same pagination and question order with repeated OCR-character damage. Its heavier type does not establish a better witness. The graphic text on the regular original resolves identification of characters, punctuation, grades, underlines and layout whenever the extraction is inconsistent.

The 35 Uno Japano images have been ordered numerically using the names supplied with the download. Images 1–18 are a separate redrawn written explanation. Their page headings, running folios, answers, boundaries and continuations were compared with the principal. They cover Q1–71 but image 6 drops the complete Q47 stem and all four slots while keeping the four choices. Images 7–9 continue S9 and all of S10 across different seams; images 10–14 continue the four S11 texts; images 14–15 give S12; images 15–16 give S13; images 17–18 divide the eligibility questions from the notice. Images 19–35 belong to a separate listening series. Files 21/22 visually repeat listening folio 3 with different bytes; files 24/25 are byte-identical listening folio 6; printed listening folios 5 and 9 are missing. These listening gaps leave no hole in the written paper.

The Xianyu **2026年12月N2真题答案与详解.pdf**, SHA-256 `23ae8ff5fd027b76f9b1b252eaf3bb92e3dbd56c46e460c493d40604bfc69076`, has a first-page key grid and 15 pages of Chinese item explanations. The full explanations and the written portion of **2026年12月N2答案.docx**, SHA-256 `f476e575cc16208ced372824db17e391631d2beb75f7ea1e00ab4ade3e67f708`, were aligned separately with the Japanese questions. The compiled PDF's first-page S6 grid repeats its S5 numbers even though its S6 item explanations support the different usage answers. Its Q3 analysis misprints an unselected reading as けっん. Its S8 grid gives 3, 1, 2, 3, 4 and usually labels the first fragment in a reconstruction as starred. Only Q46 happens to agree with the physical third slot. The DOCX agrees with 70 current keys and disagrees on Q43. The Japanese question principal uses bold highlighting on most items. Its S9 choice sets show no distinct answer emphasis, so the separate key and complete discourse supply those four grades. The written reconstruction excludes the listening MP3, the listening question PDF and transcript DOCX, and all listening grids.

| Physical page | Principal region |
|---:|---|
| 1 | Cover dated 2026-2, N2, 105 minutes; bilingual precautions; claimed 33 pages, register/name boxes. |
| 2 | S1 Q1–5 |
| 3 | S2 Q6–10 |
| 4 | S3 Q11–13 |
| 5 | S4 Q14–20 |
| 6 | S5 Q21–25 |
| 7 | S6 Q26–29 |
| 8 | S6 Q30 |
| 9 | S7 Q31–37 |
| 10 | S7 Q38–42 |
| 11 | S8 Q43–47; all four-slot layouts; no worked example |
| 12 | S9 station melody passage, Q48–51; range misprinted through 52 |
| 13 | S10 (1) email Q52, (2) creativity opening |
| 14 | S10 (2) continuation, notes, Q53, (3) bamboo bag email |
| 15 | S10 Q54; (4) discovery Q55; (5) land/sea wind opens |
| 16 | S10 (5) continuation, notes and Q56 |
| 17 | S11 (1) books and friends, Q57, Q58 stem and option 1 |
| 18 | S11 Q58 options 2–4; (2) interview passage |
| 19 | S11 (2) seven notes, Q59–60; (3) fox opening |
| 20 | S11 (3) continuation, five notes, Q61 stem and options 1–3 |
| 21 | S11 Q61 option 4, Q62; (4) discipline passage |
| 22 | S11 (4) three notes, Q63–64 |
| 23 | S12 texts A/B; Q65 and option 1 |
| 24 | S12 Q65 options 2–4, Q66 |
| 25 | S13 teachers and education opening; continues onto next page |
| 26 | S13 education continuation and seven glossary entries |
| 27 | S13 Q67–69 |
| 28 | S14 introduction and Q70–71 |
| 29 | S14 speech contest notice, eligibility, schedule, four-column table, application and contact |

## Baseline, typography and source boundaries

The principal transcription was saved before the comparative edits as `principal_baseline_N2_12_2026.json`. It includes the source Q43 grade and recoverable malformed spellings. The ledger records full typed before/after values for each subsequent correction. Reapplying its 17 entries in order reproduces the current sections byte-for-byte after common JSON serialization when the five separately authored STAR review objects are removed. The comparison includes every heading, supporting block, stem, choice index and grade.

Physical pp2–29 contain **zero observed source-body ruby**. This finding covers the assessment items, choice lists, cloze, all reading passages, notes, both emails and the information table in the complete principal. The Facebook set gives no additional positive body-ruby evidence. The reading-test words and their printed choices retain their test function. No project readings have been inserted in the authored body. The separate inspection record gives the complete page bounds and the regular-cover exception. The project annotation sidecar uses release `rubi-december-20261210-v1`.

All 14 問題 headings on pp2, 3, 4, 5, 6, 7, 9, 11, 12, 13, 17, 23, 25 and 28 are unboxed. The principal numbers individual response questions in brackets. The active native reader shows boxed question numbers. The S9 source gives an unboxed heading range and parenthetical numbers in the text. The corresponding native boxes retain the intended question links. The station melody’s title is centered in its unframed passage, and both discussion texts A and B are unframed. The two business emails have visual recipient/sender lines without enclosing frames. The contest notice is enclosed, has four centered table columns and two meaningful data rows. Its supplied form, application conditions, times, age limits, telephone, address and other visible numbers remain recoverable from the canonical Japanese. The separate data row made entirely of dashes and the damaged footer URL are accounted for in the public differences.

The exercise-target lines remain in S1, S2 and S5. No S6 choices in the principal or the Facebook redrawing carry a usage-target underline, so those choices retain plain text. In S10, the quoted Q53 expression has a principal question underline and the Facebook passage supplies the missing matching underline. In S11, Q59 underlines its question quote alone in both local sheets. The observed broad Q60 passage underline ends after なりました。 and the question underlines the narrower そんな準備. Facebook 12/13 supplies the Q62 underline in both passage and stem, stopping before 注3. In S13 Facebook 15/16 supplies the passage’s short 先生の雑談 underline already printed in Q67. All six glossary tails, 26 numbered definitions and 24 surviving inline markers are preserved. The two unused glossary labels in S13 have no invented anchors.

The reproduced front visibly gives 2026-2, N2, written language/reading and 105分, five bilingual precautions and registration/name fields. Its paired-language extent claim is 33 pages. The native cover uses the present booklet’s compiled body-folio count. The distorted registration English, the answer-row example with four circled digits, and the native regular cover’s らん over 欄 are identified separately in the public register. The reproduced page itself has no visible ruby over 欄. The native family comes from the same-level project family and is not an authentication of the supplied front.

## Web comparison and disputes

Gokakuya's English N2 session-detail URL returned HTTP 404 at review. Its Japanese dated answer article returned the complete 14 written answer sections with paraphrases in a different question order. The crosswalk in the next table maps all 71 items by topic and wording. Many numbers move within each section. Printed Japanese question order and distractors continue to come from the local question witnesses. Gokakuya gives its Q43 sentence in the same order obtained by both blind reviews but calls 小さかったころは the star. Its Q68 explanation favors a teacher who *frequently* encouraged the pupil, while the surviving pupil quotation recalls a single encounter and the feeling that someone cared. The local option 2 is retained. Its Q70 changes ヘーゼル to ベーゼル; the age, residence, 5:30 speech and local name identify the same entrant. [Gokakuya dated answers](https://gokakuya.com/ja/jlpt-n2-december-2026-answers)

NihongoAZ provides the “today” deadline for local Q38 in its grammar Q40. Its discipline answer at reordered Q61 asserts an exclusively praised upbringing that the passage does not attribute to contemporary supervisors. The applicable local Q63 answer is 1. Its crops and answer summaries are secondary, as is Haru’s explicitly attributed Hujiang reconstruction. Their common order and matching errors preclude treating the sites as independent votes. [NihongoAZ answer reconstruction](https://nihongoaz.com/jlpt-n2-12-2026.html) and [Haru’s source statement](https://harujlpt.com/en/jlpt-answers/2026-12/n2)

Earlier independently dated reproductions of Mori Hiroshi’s 『読書の価値』 allow two narrow corrections in S11(1). The author guesses what a prospective friend might know, 知っていそうだ, and a reader wants 自身 recognized. Other local wording and the target’s explicit （中略） survive because the test adaptation and the earlier literary excerpts have different boundaries and wording. [Osaka Kaisei school, first page of its Japanese paper](https://www.osaka-kaisei.ac.jp/kaisei_cms/wp-content/uploads/R5%E5%9B%BD%E8%AA%9E-%E5%9C%A7%E7%B8%AE.pdf#page=1) and [Notre Dame Jogakuin, earlier Japanese paper](https://www.notredame-jogakuin.ed.jp/cms/wp-content/uploads/2020/07/2020%E9%AB%98%E6%A0%A1%E5%9B%BD%E8%AA%9E.pdf#page=3)

Private STAR reviews were completed from transcribed stems and the four printed-order fragments with no grade or visible star position supplied. Two independent initial reviews agree across all five best orders. The physical p11 slots are all third, visually read separately for every question, including the wrapped Q45 line. The redrawn Facebook 6.jpg independently shows the placement for Q43–46 within that sheet. It cannot testify to Q47’s slot. Question hashes bind the final stem, original option order and chosen grade to the review records. Q43’s possible alternate placement of 息子が in the second reviewer’s discussion still leaves the family-outing phrase third. The scoring choice is resolved.

The public cases preserve four medium-confidence applied reconstructions (Q14 choice 2, interview ending, discipline passage and Q66 choice 1) and three unresolved questions (Q15’s third choice ばかげん, the existence/content of a worked STAR example, and the two S13 orphan definitions). Both full local written reproductions omit the worked STAR example. The July comparable and standard task format cannot supply a same-sitting sentence. The education piece has no occurrence of スパン or 性急 despite its surviving glossary entries 6 and 7. The conclusion still supports Q69. Exact-phrase research and the explanatory PDF yielded no verbatim missing paragraph. The case retains the two definitions and leaves the location and extent open.

Uno Japano’s publisher page explicitly attributes its question sheets to community recollections. I inspected every public preview image. The three written previews reproduce the same redesigned folios 1, 2 and 18 seen in the local Facebook set; the other content shows a promotional graphic, a generic practice front, and two listening pages. Folio 2 retains the exact Q14 and Q15 irregularities. Folio 18 repeats the two-row table and the municipal URL adopted in the editorial. The publisher’s own generic front gives 110 minutes and ten question pages, while the regular Xianyu target front and the published N2 timetable establish 105 minutes. These same-edition previews add traceable distribution evidence but do not establish custody of the Xianyu reproduction. [Uno Japano’s question preview](https://unojapano.com/question-papers-jlpt-n2-12-2026/) and [JLPT test-section timetable](https://www.jlpt.jp/e/guideline/testsections.html)

The publisher also presents a visually different series of 21 recalled-answer cards. I checked cards 1–3 with its three written answer grids, 4–16 with its re-ordered written keywords and short answers, and the listening boundary at cards 17–21. Card 12 gives complete assembled strings including the local Q47 comparison, in its own Q44. It drops the printed slots entirely. The same card grades family-outing Q43 with choice 2 despite grouping the four fragments in the linguistically recovered order. Card 16 marks the individual feeling of being cared about for Q68 and the advice to allow time for Q69. The series does not supply the surviving education text, its last two note anchors, a worked STAR example, or Q15’s remaining distractors. PassJapanese similarly lists the second childhood fragment, with no item page showing its position. [Uno Japano’s recalled-answer cards](https://unojapano.com/detailed-answers-jlpt-n2-12-2026/) and [PassJapanese’s dated answer comparison](https://passjapanese.com/ja/blog/jlpt-n2-december-2026-answers)

## Contextual grading for every item

The option column uses the principal’s printed order. The web column only identifies the separately matched item. The rationale derives from the Japanese exercise and the passage or notice on which it depends.

| Local Q | Page | Key | Matched Gokakuya Q | Contextual decision |
|---:|---:|---:|---:|---|
| 1 | 2 | 3 | 2 | 端 means the edge where the object can be put out of the way. Here it is はし. |
| 2 | 2 | 4 | 1 | The compound for a supply of water is 供給, read きょうきゅう, with both palatal sounds and an unvoiced second initial. |
| 3 | 2 | 1 | 5 | 弱点 in 弱点を克服する is じゃくてん. The similar reading けってん belongs to 欠点. |
| 4 | 2 | 4 | 3 | The adjective 幼稚, describing immature anger, is ようち. |
| 5 | 2 | 2 | 4 | The transitive verb 詰める is つめる, giving the printed te-form つめて. |
| 6 | 3 | 1 | 7 | The outlook desired for next year is 景気, economic conditions. |
| 7 | 3 | 4 | 8 | An object sticking into a tire is described by 刺さっている, from 刺さる. |
| 8 | 3 | 2 | 6 | A parking area for bicycles is a 駐輪場. The variants with 停 or 車 name different things or misspell the word. |
| 9 | 3 | 3 | 10 | 荒っぽい describes Kimura’s rough manner. The other proposed initial characters do not write this adjective. |
| 10 | 3 | 1 | 9 | Deleting data is データを削除する. 消去 names a similar operation with a different reading. |
| 11 | 4 | 4 | 12 | 食べごたえがある means that a dish is substantial or satisfying to eat. |
| 12 | 4 | 3 | 13 | 医師の管理下で means under medical supervision. The suffix 下 attaches to 管理. |
| 13 | 4 | 1 | 11 | The office held by someone who supports the committee chair is 副委員長. |
| 14 | 5 | 1 | 16 | Unusually splendid dishes are 豪華な料理. 偉大な can describe greatness but is the wrong type of assessment here. |
| 15 | 5 | 1 | 17 | The meeting was not scheduled as the speaker believed, so it was 私の勘違い. The malformed third choice does not create a competing answer. |
| 16 | 5 | 2 | 14 | Large trucks passing and strong winds can make a house physically shake, 家が振動する. |
| 17 | 5 | 3 | 15 | Two former university acquaintances now cooperate as business partners, 仕事上のパートナー. |
| 18 | 5 | 4 | 20 | The meeting ran longer than expected, so the earlier prediction 予想がはずれた. |
| 19 | 5 | 3 | 18 | Resistance or reluctance about eating alone is expressed by 抵抗を感じる. |
| 20 | 5 | 2 | 19 | The conventional mimetic expression for shaking with cold is ぶるぶる震える. |
| 21 | 6 | 1 | 22 | Taking up a task, 取りかかる, means starting it. The adverb そろそろ supports the advice to begin. |
| 22 | 6 | 4 | 21 | Evaluating someone’s 意欲 is evaluating their やる気 to act. |
| 23 | 6 | 1 | 24 | 会釈する means to give a slight bow, おじぎをする. |
| 24 | 6 | 2 | 25 | A plate’s あわい青色 is pale blue. うすい expresses the low intensity of that color. |
| 25 | 6 | 3 | 23 | 稽古する is 練習する, often for a skill or performance. |
| 26 | 7 | 3 | 27 | Production has a process, 生産の過程. The other choices need a stage, itinerary, or application procedure. |
| 27 | 7 | 1 | 28 | めったに…ない expresses an infrequent event, as with snowfall in a region. The other examples refer to a quantity or one particular occasion. |
| 28 | 7 | 2 | 26 | The two-dimensional area of a triangle is its 面積. Distances, food quantities and a child’s growth require other measures. |
| 29 | 7 | 3 | 30 | ほどく undoes a knot, as when untying and retying a shoelace. |
| 30 | 8 | 4 | 29 | 整備 applies to infrastructure made fit for use, here a sidewalk that is now easy to walk on. |
| 31 | 9 | 1 | 34 | 気にするあまり gives excessive worry as the cause of repeatedly withholding an opinion. |
| 32 | 9 | 3 | 33 | 働きつつ introduces two simultaneous activities, practicing surgery and writing a prize-winning novel. |
| 33 | 9 | 2 | 32 | そうすると introduces the consequence of leaving at 3:30, insufficient time to buy souvenirs before the 4 o’clock train. |
| 34 | 9 | 3 | 36 | 乾ききる expresses drying completely. Putting the trousers away before that point explains the mold. |
| 35 | 9 | 4 | 31 | 仕事を通じて gives the means through which the spouses met. |
| 36 | 9 | 1 | 35 | せっかくだから takes advantage of the fresh corn being offered and leads to the customer's tentative purchase. |
| 37 | 9 | 2 | 38 | ということだ states what the reply 行けたら行く amounts to in the speaker’s interpretation. |
| 38 | 10 | 1 | 40 | The mother tells her child to clean in advance. しときなさいよ contracts しておきなさいよ and has the required imperative force. |
| 39 | 10 | 4 | 37 | もう少し部屋が広いとよかったな expresses a retrospective wish after the speaker's stay. |
| 40 | 10 | 3 | 42 | The speaker has acquired an obligation to visit the professor. 行かなきゃいけなくなっちゃって trails off naturally as the reason for postponing karaoke. |
| 41 | 10 | 2 | 39 | 走れっこない is the brother’s emphatic dismissal of the runner’s ability. |
| 42 | 10 | 4 | 41 | The speaker intends to ask the boss to give a junior colleague the opportunity to lead, 担当させてやってほしい. |
| 43 | 11 | 4 | 43 | 息子が小さかったころは forms the childhood frame, よく家族で出かけたものだが recalls a habit in contrast with 今では. Order 3–2–4–1 puts option 4 in the visible third slot. The other blind reader’s secondary parse also keeps 4 third. |
| 44 | 11 | 3 | 45 | 指導するにあたり frames the activity. 最も大切にしていることは introduces its governing principle, and 一人一人の個性に合わせた modifies the following 指導. Order 1–4–3–2 places 3 third. |
| 45 | 11 | 4 | 46 | 誰にでもわかるように modifies 説明することも. 我々専門家の重要な役割の joins 一つ. Order 2–1–4–3 places 4 third. |
| 46 | 11 | 3 | 47 | いくら企画やアイデアが優れていても opens a concession. その良さが相手に伝わらなければ supplies the condition for 意味がない. Order 4–1–3–2 places 3 third. |
| 47 | 11 | 1 | 44 | 生活する場所というより introduces the comparison. 大学の研究室のような感じがする modifies the following 部屋. Order 4–3–1–2 places 1 third. |
| 48 | 12 | 2 | 48 | After complaints about loud bells and the difficulty of turning them down, そこで introduces the solution of using music. |
| 49 | 12 | 4 | 49 | The new advantage is comparative. The ending of a melody is easier to anticipate than a bell's, ベルよりも. |
| 50 | 12 | 1 | 50 | The compositions and songs are used. Passive connective 使われており continues into their pleasing listeners without changing the subject to an agent. |
| 51 | 12 | 3 | 51 | なったといっていいだろう sums up the evidence that station music has become a source of enjoyment as well as a signal. |
| 52 | 13 | 4 | 55 | The sender attaches three proposals and asks the recipients to consider them and gather opinions before the next meeting. No final selection or revision is requested. |
| 53 | 14 | 2 | 56 | Recognizing a genuinely new form requires knowledge of all preceding forms. Acquiring that knowledge demands the time and effort described. |
| 54 | 15 | 1 | 53 | The requested bag is sold out and the shop cannot accept the order. The new November design is offered for future consideration. |
| 55 | 15 | 3 | 52 | Noticing a flower that one previously overlooked creates a changed, newly aware self. That change produces the pleasure. |
| 56 | 16 | 3 | 54 | Tokyo’s hot nighttime land can keep drawing sea air inland, carrying the smell of the shore after dark. |
| 57 | 17 | 3 | 63 | The recent tendency is toward 確認, choosing books that reinforce one's existing opinions. |
| 58 | 17–18 | 2 | 64 | The author personally prefers 未知 and seeks something interesting that he does not already know. |
| 59 | 19 | 2 | 57 | Exhaustive preparation led the interviewer to think he already knew the subject. His curiosity diminished before the meeting. |
| 60 | 19 | 4 | 58 | The new preparation uses materials to imagine the interviewee’s circumstances and position, including how that person might think. |
| 61 | 20–21 | 4 | 59 | The fox carries the egg first, digs with its forefeet, lays the egg down and pushes earth over it with its nose. |
| 62 | 21 | 3 | 60 | Scattering caches preserves some food when another animal steals from one site. The passage explicitly explains the remaining reserves. |
| 63 | 22 | 1 | 61 | The writer sees many leaders assuming recognition and praise alone will motivate others. The passage does not say they personally experienced only praise. |
| 64 | 22 | 4 | 62 | After public criticism, the writer advocates explaining its reason and timing, then pointing out the direction for future action. |
| 65 | 23–24 | 1 | 65 | Writer A describes fear of a poor assessment, and B describes a wish to win approval. Both employees care about the supervisor’s evaluation. |
| 66 | 24 | 4 | 66 | A would set a rule for when to consult. B would explain how consulting helps the employee learn and grow. |
| 67 | 27 | 3 | 67 | Casual talk lets students see the teacher outside the teaching role. The passage says this personal side especially interests them. |
| 68 | 27 | 2 | 68 | One thoughtful greeting encouraged a student who felt seen. Frequent support, a solved problem and the teacher’s knowledge of the circumstances are all absent. |
| 69 | 27 | 4 | 69 | The author describes educational effects remembered ten or twenty years later. This supports patience when looking for results. |
| 70 | 28 | 4 | 70 | Only 29-year-old Hazel meets the local-residence condition and the adult seven-minute limit at 5:30. José is an elementary pupil, Jean lacks a connection with the city, and Naomi exceeds the youth five-minute limit. |
| 71 | 28 | 3 | 71 | Applicants must declare in advance any small object they plan to show. Commercial manuscript paper is permitted, both documents can be submitted together, and the filming box opts out of publication. |

## Practice-index assessment of the principal

Unverified source history supplies a base of 1000. The 15 distinct written fields below yield two major defects, eleven minor defects and two uncertain fields. There are zero demonstrated missing scored/support units and zero unresolved identity or structural metadata flags. Concern points are 34 and the resulting current index is 1034. Assess the strongest applicable condition once per field, including subsequently confirmed repairs. A rubric may omit the usual worked example in these copies. The surviving evidence cannot establish that a slot or whole supporting block disappeared from this sitting. The unanchored education notes occur in an already assessed field. The malformed bilingual front and native numbering are documented administrative comparisons outside the scored-content field count.

| Category | Stable field | Source concern |
|---|---|---|
| major_defects | `vocab-q043 /key` | Wrong highlighted answer at a clearly visible third-position star. |
| major_defects | `reading-b007 /content` | The concluding object of losing interest in the interviewee is replaced by losing the person’s talk. This crosses the central semantic contrast used by Q59–60. |
| minor_defects | `vocab-q038 /stem` | The monthly cleaning deadline conflicts with the visit tomorrow. |
| minor_defects | `vocab-s09 /heading` | The range runs one question past the four actual blanks. |
| minor_defects | `vocab-b001 /content` | The last paragraph has a malformed verb and lacks its closing stop. |
| minor_defects | `reading-b002 /content` | The reference quoted at Q53 lacks its passage underline. |
| minor_defects | `reading-b006 /content` | Incorrect hearsay and a homophone alter the comparison. Other sentences independently establish both tested propositions. |
| minor_defects | `reading-b008 /content` | The passage lacks the Q62 reference underline. |
| minor_defects | `reading-q062 /stem` | The question lacks its matched quoted underline. |
| minor_defects | `reading-b009 /content` | An animate child is given an anomalous existential verb. |
| minor_defects | `reading-q066 /options/0` | A duplicated accusative damages a rejected distractor. |
| minor_defects | `reading-b012 /content` | The Q67 target loses its underline. Two unreferenced printed glosses also leave a potential loss of prose unresolved in the same field. |
| minor_defects | `reading-b013 /content` | A stray rule appears as a data row and the footer URL is malformed. |
| uncertain_fields | `vocab-q014 /options/1` | Two question witnesses print 偉大 and the explanation supplies 偉大な. Historical distractor construction remains uncertain. |
| uncertain_fields | `vocab-q015 /options/2` | The intentionality and source wording of ばかげん remain unresolved. |

## Integrity checks

The modern 4.1.0 JSON Schema passed. The STAR validator reports five verified, zero held and zero merely accepted. All 42 source-member hashes were recomputed. Each public case/difference snapshot was checked against the final typed value, every difference cites actual positive physical pages of the selected principal, each case link resolves, and every unbundled supporting study witness is marked reference-only. The authoritative document contains 99 unique section/item identifiers, all four choices for each question, the 14 supporting blocks, a four-column contest table with two divisions, and no source-body ruby. The private ledger replay exactly matches the scored content, and its maintained byte prefix is protected against rewriting.

| Resource | SHA-256 |
|---|---|
| `principal_baseline_N2_12_2026.json` | `929564638cfece49b8e2c415e5db71acacd41e6b032ca0b330465ed3e57d3a85` |
| `fixlog_N2_12_2026.jsonl` | `2cbec1b90f8ab193c79b5adacd8ea7a19d51d24ba889eaadb7e2fa17ac9aad0d` |
| `star_blind_reviews_N2_12_2026.json` | `a972b60d2432072b4e659fb1749a154a27bf9063347a11f8e57faedbf668603e` |
| `editorial_N2_12_2026.json` | `3e771a6028eb833548773196f7c5a28ef563db0acea54527cb906a6192f67bb1` |
| `principal_differences_N2_12_2026.jsonl` | `35ab0b8793af6fc90cce8b47d465429a4b1a60f3d162ffc0f7b0d869316b85ad` |
| `unresolved_cases_N2_12_2026.jsonl` | `89f35f153f9533660c4a78501f88d8bb8c245291f839d1a83e7ef4e202116dff` |
| `source_ruby_inspection_N2_12_2026.json` | `1af0ce796c8b4d001b4b3e69d4c8c168208f4165642e4f305397e26437011ded` |

The separate [front transcription](cover_transcription_N2_12_2026.json) preserves the visible bilingual administrative text, including the example digits and とこるに in precaution 5. It supplements the original baseline cover observations.

## Native proof

Both issued PDFs contain 32 physical pages. Their bilingual precaution 4 correctly states 31 body folios. The regular PDF is `f8f052a06f91fb73fa61bfb454dbf1833500b0ace6072091b3d31d81a8b9b8a9`; the no-rubi PDF is `b00a0154101d3b53dfd3dce0d60c89715a22abde24576e8f8c6fbc3d22895ae1`. The independently rendered page contact sheets were examined from front to back for both variants. The STAR groups occupy physical p11, the centered title and four boxed cloze numbers appear on p12, the A/B material is unframed on p27, and the complete framed notice, table and footer fit together on p32. The emitted native content in both variants confirms five dialogue items, 24 in-text glossary anchors, one centered melody title and zero default cloze or paired-text frames.

## Restored readings and reader verification

The fresh same-level scoring pass evaluated 2,287 occurrences. The reviewer checked 129 occurrences and admitted 127 groups covering 212 of 3,443 kanji in the text projection, against a section-level allowance totaling 226. The remaining 14 units belong to the protected usage task. Both rendering paths checked field hashes, occurrence spans, overlaps and protected answer targets. Removing the readings restores exactly the authored base text. [Section coverage](rubi_coverage_N2_12_2026.json) · [Occurrence decisions](rubi_review_N2_12_2026.json)

Both installed readers were exercised at 1280 and 390 pixels in Chromium. The practice reader exposed all 71 questions with their four choices in order, and its five STAR rows revealed the verified solutions. Switching rubi visibility exposed all 127 groups and preserved the base text. The four-column contest table and both readers fit the mobile viewport. The links from the level page, both downloads and the review’s source-page links opened locally. The saved baseline, case and difference snapshots, two installed PDFs and AI export passed their individual checks. [Release verification](release_verification_N2_12_2026.json)

## Independent answer review on 12 December 2026

A fresh offline reviewer received the 71 written questions, headings and passages with the printed STAR slots. Keys, solved orders, source comments and previous decisions were withheld. The [review and individual explanations](blind_key_review_N2_12_2026.json) agree with all 71 current grades and all five STAR orders. The published question text, keys, fixlog, cases and principal differences remain unchanged.

| Local items | Retained choices | Adjudication |
|---|---|---|
| Q26–30 | 3, 1, 2, 3, 4 | The separate PDF’s usage grid duplicates the preceding section. Its explanations and the independent usage judgments support the current sequence. |
| Q43–47 | 4, 3, 4, 3, 1 | Each printed star is in slot three. The competing grid has 3, 1, 2, 3, 4. For Q43 the principal and several recall keys give 2, but 息子が・小さかったころは・よく家族で出かけたものだが・今では places the family-outing fragment third. |
| Q63 | 1 | The claim that supervisors experienced only praise as children is unsupported. The passage describes their belief in other ways of motivating people. |
| Q68 | 2 | A single greeting made the learner feel noticed. The competing claim of frequent encouragement exceeds the anecdote. |
| Q69 | 4 | The delayed effects of teaching support patience. The reviewer gave this inference medium confidence because two glossary entries have no anchor. Case C007 remains open. |

The review evaluates the written reconstruction. The historical answer sheet and the missing educational passage material remain unverified.
