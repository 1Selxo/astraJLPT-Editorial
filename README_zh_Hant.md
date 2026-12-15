# astraJLPT-Editorial

[English](README.md) · [Bahasa Indonesia](README_id.md) · [Tiếng Việt](README_vi.md) · [简体中文](README_zh_Hans.md) · **繁體中文** · [請幫忙翻譯](astraJLPT/locale/README.md)

第一次到訪的話，先點進這個網站看看吧。

**網站：** https://astrajlpt.github.io/astraJLPT-Editorial/

![astraJLPT 級別選擇與閱讀設定](additional-assets/readme/site-overview.webp)

這個 repo 整合了歷年JLPT 筆試（沒有聽力部分）的 HTML、PDF 和 JSON檔案 。
你可以用瀏覽器開啟，嘗試過往的題目，進度也會得以保存；
下載整理好，排版精緻的 PDF；
或是把 JSON 丟給你的 LLM ，想問甚麼，想怎麼對待都悉隨君便。

聽力練習請參考 [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook)。

## 我想打印 PDF！

下載 [PDF](astraJLPT/assets/pdfs/) 或[無假名注音 PDF](astraJLPT/assets/pdfs-norubi/)。

rubi 就是 ふりがな。

也可以在網站上點選 **PDF ↗** 超連結，開啟相應的 PDF 。

<details>
<summary>網絡版顯示的PDF與主要參照 PDF的差異</summary>

`astraJLPT/assets/pdfs/` 和 `astraJLPT/assets/pdfs-norubi/` 裏的 PDF 是用 `pdf-render/` 排版生成的版本。
主要參照 PDF 是校訂時採用的主要參考檔案，位於 `astraJLPT/assets/principals` ，或者 `additional-assets/principals` （以避免網站超越 1GB ）。
可以經過網站的連結（都在 `levels/` 選單裏，部分要開啟開發者模式才會顯示），也可以直接從 GitHub 下載。

</details>

## 我想問LLM關於過往試卷的特定問題！

在 [AI 可用 JSON](ai-ready-json/) 下載 **所有練習試卷的筆試題目**，共 5 個 JSON 檔案。把檔案傳給 LLM，讓LLM依據這些資料解答你任何 JLPT 相關的問題。每個檔案不到 9 MB，由 `editorial-json/` 生成。大多數分析任務用這些就足夠了。

## 概況

目前收錄 203 個條目，涵蓋語彙、文法和閱讀：新制 N1–N5、舊制 1–4 級、官方練習冊及樣題。部分條目不完整，缺失內容和暫定選擇均有紀錄。

錯誤由 LLM GPT-6 Astra 在最高推理強度下修正。這表示它比較了現有的依據並作出校訂，不代表已找到所有錯誤，也不代表所有重建都是正確無誤的。公開檢視紀錄說明了暫定修正、替代方案及尚存缺失。

[繼續閱讀英文版](README.md#developers-and-auditors)
