# astraJLPT-Editorial

[English](README.md) · **Bahasa Indonesia** · [Tiếng Việt](README_vi.md) · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [tolong bantu terjemahin](astraJLPT/locale/README.md)

pertama kalinya disini? nih coba lihat websitenya.

**Website:** https://astrajlpt.github.io/astraJLPT-Editorial/

![Pilihan level dan pengaturan pembaca astraJLPT](additional-assets/readme/site-overview.webp)

repo ini berisi bagian tertulis JLPT (tanpa listening) dalam HTML, PDF, dan JSON. Kamu bisa latihan di browser yang menyimpan jawabanmu, mengunduh PDF yang tertata rapi, atau kasih aja JSON ke LLM kamu buat ditanyain apa aja yang kamu mau.

Untuk latihan Listening (聴解), lihat [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook).

## Aku mau mencetak PDF-nya

Unduh [PDF](astraJLPT/assets/pdfs/) atau [PDF tanpa rubi](astraJLPT/assets/pdfs-norubi/).

rubi adalah ふりがな.

Atau, klik tautan **PDF ↗** di website untuk membuka edisi PDF yang sesuai.

<details>
<summary>Jelaskan pdfs vs PDF acuan utama</summary>

PDF di `astraJLPT/assets/pdfs/` dan `astraJLPT/assets/pdfs-norubi/` adalah edisi yang ditata menggunakan `pdf-render/`. PDF acuan utama adalah dokumen rujukan di `astraJLPT/assets/principals` atau `additional-assets/principals` supaya ukuran website tetap di bawah 1GB. Semua PDF bisa dibuka lewat tautan di menu `levels/` di website (beberapa tautan hanya muncul saat mode developer aktif), atau kamu bisa mengunduhnya satu per satu dari GitHub, boleh juga.

</details>

## Aku mau bertanya ke LLM tentang soal-soalnya

Unduh **semua soal latihan tertulis JLPT** sebagai 5 berkas JSON di [JSON siap pakai untuk AI](ai-ready-json/). Lampirkan ke LLM kamu dan bilangin untuk merujuk ke berkas-berkas itu setiap kali kamu bertanya tentang JLPT. Tiap berkas berukuran di bawah 9 MB dan dibuat dari `editorial-json/`. Untuk sebagian besar tugas analisis, ini sudah cukup.

## ringkasan

Koleksi saat ini memiliki 203 unit yang mencakup Vocabulary (語彙), Grammar (文法), dan Reading (読解): N1–N5 modern, Level 1–4 lama, buku latihan resmi, dan contoh soal. Beberapa unit belum lengkap; bagian yang hilang dan keputusan-keputusan sementara dicatat.

Kesalahan diperbaiki oleh LLM, GPT-6 Astra, dengan tingkat penalaran maksimum (max). Artinya, model membandingkan bukti yang tersedia dan membuat koreksi editorial; bukan berarti semua kesalahan telah ditemukan atau setiap rekonstruksi sudah pasti. Catatan tinjauan publik menjelaskan perbaikan sementara, alternatif, dan kekurangan yang tersisa.

[Lanjutkan membaca dalam bahasa Inggris](README.md#developers-and-auditors)
