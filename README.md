# File Tools

Bộ công cụ web tách riêng khỏi dự án `get-image`, chạy độc lập (chỉ frontend).

## Chức năng
- Excel File Matcher
- Xóa trùng Excel
- Giảm size hình
- Đổi tên thư mục
- Ảnh → PDF: chọn 1 thư mục có nhiều thư mục con chứa ảnh, tạo 1 file PDF trùng tên mỗi thư mục con với nội dung là các ảnh bên trong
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
