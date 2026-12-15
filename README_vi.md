# astraJLPT-Editorial

[English](README.md) · [Bahasa Indonesia](README_id.md) · **Tiếng Việt** · [简体中文](README_zh_Hans.md) · [繁體中文](README_zh_Hant.md) · [giúp mình dịch nhé](astraJLPT/locale/README.md)

<!-- AI translation draft. -->

nếu mới ghé qua, xem thử trang web nhé.

**Trang web:** https://astrajlpt.github.io/astraJLPT-Editorial/

![Chọn cấp độ và cài đặt trang đọc astraJLPT](additional-assets/readme/site-overview.webp)

repo này có các phần thi viết của JLPT (không có nghe) ở dạng HTML, PDF và JSON. Bạn có thể luyện trên trình duyệt có lưu tiến độ, tải PDF gọn nhẹ và dàn trang đẹp, hoặc đưa JSON cho tác tử LLM để hỏi gì cũng được hay làm bất cứ thứ gì bạn muốn.

Để luyện nghe, xem [JLPT Choukai audiobook](https://github.com/astraJLPT/JLPT-Choukai-audiobook).

## Mình muốn in PDF

Tải [PDF](astraJLPT/assets/pdfs/) hoặc [PDF không có rubi](astraJLPT/assets/pdfs-norubi/).

rubi là ふりがな.

Hoặc bấm liên kết **PDF ↗** trên trang web để mở bản PDF tương ứng.

<details>
<summary>Giải thích pdfs và PDF đối chiếu chính</summary>

Các PDF trong `astraJLPT/assets/pdfs/` và `astraJLPT/assets/pdfs-norubi/` là bản được dàn trang bằng `pdf-render/`. PDF đối chiếu chính là tài liệu tham chiếu trong `astraJLPT/assets/principals` hoặc `additional-assets/principals` để giữ trang web trong mức 1GB. Bạn có thể mở tất cả các tệp PDF qua các liên kết trong menu `levels/` trên trang web (một số liên kết chỉ hiện khi bật chế độ nhà phát triển), hoặc bạn cứ tải từng tệp từ GitHub cũng được, cách nào cũng ổn.

</details>

## Mình muốn hỏi LLM về các đề

Tải **tất cả các đề luyện tập phần thi viết** dưới dạng 5 tệp JSON ở [JSON dùng ngay cho AI](ai-ready-json/). Đính kèm cho LLM và bảo nó tham khảo các tệp mỗi khi bạn hỏi gì liên quan đến JLPT. Mỗi tệp dưới 9 MB và được tạo từ `editorial-json/`. Với phần lớn tác vụ phân tích thì vậy là đủ.

## tóm tắt

Bộ sưu tập hiện có 203 đơn vị tư liệu về từ vựng, ngữ pháp và đọc hiểu: N1–N5 hiện đại, cấp 1–4 hệ cũ, sách luyện tập chính thức và đề mẫu. Một số đơn vị chưa đầy đủ; các phần thiếu và lựa chọn tạm thời đều được ghi lại.

Các lỗi được LLM GPT-6 Astra sửa ở mức suy luận tối đa. Nghĩa là mô hình đã so sánh bằng chứng hiện có và thực hiện chỉnh sửa biên tập; không có nghĩa mọi lỗi đều đã được tìm thấy hay mọi phần phục dựng đều chắc chắn. Các bản ghi rà soát công khai giải thích những chỉnh sửa tạm thời, phương án khác và phần còn thiếu.

[Đọc tiếp bằng tiếng Anh](README.md#developers-and-auditors)
