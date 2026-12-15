# astraJLPT-Editorial

[English](README.md) · [Bahasa Indonesia](README_id.md) · [Tiếng Việt](README_vi.md) · **简体中文** · [繁體中文](README_zh_Hant.md) · [请帮忙翻译](astraJLPT/locale/README.md)

<!-- AI translation draft. -->

第一次来的话，先去网站看看吧。

**网站：** https://astrajlpt.github.io/astraJLPT-Editorial/

![astraJLPT 级别选择与阅读设置](additional-assets/readme/site-overview.webp)

这个 repo 提供 HTML、PDF 和 JSON 格式的 JLPT 笔试部分（没有听力）。你可以在浏览器里做题，进度会保存；下载轻巧、排版好看的 PDF；或者把 JSON 丢给你的 LLM 智能体，想问什么、想拿来做什么都行。

听力练习请看 [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook)。

## 我想打印 PDF

下载 [PDF](astraJLPT/assets/pdfs/) 或[无注音 PDF](astraJLPT/assets/pdfs-norubi/)。

rubi 就是 ふりがな。

也可以在网站上点击 **PDF ↗** 链接，打开对应的 PDF 版本。

<details>
<summary>解释一下 pdfs 和主要参照 PDF</summary>

`astraJLPT/assets/pdfs/` 和 `astraJLPT/assets/pdfs-norubi/` 里的 PDF 是用 `pdf-render/` 排版生成的版本。主要参照 PDF 是放在 `astraJLPT/assets/principals` 或 `additional-assets/principals` 的参考文档，这样网站就能控制在 1GB 以内。网站的 `levels/` 菜单里有所有 PDF 的链接（部分链接要开启开发者模式才能看到），也可以直接从 GitHub 一份一份下载，怎么方便怎么来。

</details>

## 我想问 LLM 关于试卷的问题

在 [AI 可用 JSON](ai-ready-json/) 中下载 **所有练习试卷的笔试题目**，共 5 个 JSON 文件。把文件附给 LLM，让它在你问任何 JLPT 相关问题时都参考这些文件。每个文件都不到 9 MB，由 `editorial-json/` 生成。大多数分析任务用这些就够了。

## 概况

目前收录 203 个条目，覆盖词汇、语法和阅读：新制 N1–N5、旧制 1–4 级、官方练习册及样题。部分条目不完整；缺失内容和暂定选择均有记录。

错误由 LLM GPT-6 Astra 在最高推理强度下修正。这意味着它比较了现有证据并作出校订，不代表所有错误都已找到，也不代表每一处重建都已确定。公开复核记录说明了暂定修正、备选方案及尚存的缺失。

[继续阅读英文版](README.md#developers-and-auditors)
