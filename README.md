# En-Vi Lingua — Extension Dịch & Học Tiếng Anh (Chrome / Edge)

Tiện ích mở rộng **Manifest V3** chạy trực tiếp trên Google Chrome và Microsoft Edge, không cần API key hay bước build phức tạp.

## Tính năng chính

1. **Dịch tức thì trên mọi trang web (`Anh ↔ Việt`)**:
   - Bôi đen từ đơn, cụm từ hoặc **cả câu / đoạn văn** trên web -> bấm nút nổi **"Dịch"** hoặc chuột phải -> **"Dịch ... (En-Vi Lingua)"**.
   - Tự động nhận diện ngôn ngữ Anh / Việt hoặc chọn thủ công `Anh → Việt` / `Việt → Anh`.
   - Hiển thị **phiên âm IPA**, **phát âm audio** (MP3 từ điển + Web Speech API), **nghĩa theo từ loại**, **câu ví dụ song ngữ (EN + VI)** và **từ đồng nghĩa**.
   - Lưu trực tiếp từ vựng (kèm câu ngữ cảnh & đường dẫn trang web) vào bộ từ mong muốn.

2. **Popup tra nhanh ở thanh công cụ**:
   - Tra nhanh từ, cụm từ, cả câu; xem chuỗi ngày học (`Streak`) và số từ cần ôn hôm nay.

3. **Phòng Học Tập (Learning Studio)**:
   - **Flashcard (Học giãn cách SM-2)**: Thuật toán SuperMemo-2 với 4 mức đánh giá (`1. Quên`, `2. Khó`, `3. Tốt`, `4. Dễ`), tự động tính lịch ôn tập tiếp theo, hỗ trợ phím tắt `Space` (lật thẻ), `1-4` (chấm điểm), `R` (nghe phát âm).
   - **Match Word**: Trò chơi ghép cặp từ tiếng Anh ↔ nghĩa tiếng Việt tính thời gian và lưu kỷ lục.
   - **Test (Kiểm tra tổng hợp)**: Hỗ trợ Trắc nghiệm Anh → Việt, Trắc nghiệm Việt → Anh, Gõ từ (Spelling có gợi ý), Nghe & Gõ từ (Listening), Hỗn hợp, kèm chế độ ôn lại các câu sai và tự động cập nhật SM-2.
   - **Bộ từ vựng & Phân loại**: Tạo/sửa/xoá bộ từ vựng (Decks), gắn nhãn phân loại (`#ielts`, `#work`, `#daily`...), lọc theo bộ, nhãn, từ loại, mức độ thành thạo (`Mới`, `Đang học`, `Thành thạo`), tự động tra IPA/nghĩa khi thêm từ thủ công, và Sao lưu / Khôi phục JSON.

4. **Đồng bộ GitHub Private Repository**:
   - Kết nối trực tiếp tới Private Repo của bạn bằng Fine-grained Personal Access Token (quyền `Contents: Read and write`).
   - Hỗ trợ **Đẩy lên GitHub**, **Kéo về (Gộp thông minh)** giữ tiến độ SM-2 mới nhất, **Khôi phục ghi đè**, và **Auto-sync** sau khi học hoặc thêm từ.

## Cách cài đặt vào Chrome / Edge

1. Mở trình duyệt **Chrome** (`chrome://extensions`) hoặc **Edge** (`edge://extensions`).
2. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
3. Nhấn **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục `d:\Code\En-Vi-extension`.
4. Ghim (Pin) biểu tượng **En-Vi Lingua** lên thanh công cụ để sử dụng nhanh.

## Chạy kiểm thử đơn vị (Unit Tests)

```bash
npm test
```
