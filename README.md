# File Tools

Bộ công cụ web tách riêng khỏi dự án `get-image`, chạy độc lập (chỉ frontend).

## Chức năng
- Excel File Matcher
- Xóa trùng Excel
- Giảm size hình
- Đổi tên thư mục
- Ảnh → PDF: chọn thư mục lẻ chỉ có ảnh → 1 PDF trùng tên thư mục đó; chọn thư mục có nhiều thư mục con → mỗi thư mục con 1 PDF chứa ảnh bên trong. Có thể chọn riêng thư mục lưu kết quả.
- Chuyển EST

## Chạy
```bash
npm install
npm run dev
```

Mở địa chỉ Vite in ra (mặc định http://localhost:5173).

## Lưu ý
- Các chức năng chọn thư mục/file dùng File System Access API, nên chạy trên Chrome/Edge (desktop).
- "Chuyển EST" lưu cấu hình mapping/template trong `localStorage` của trình duyệt.
