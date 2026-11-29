# FindIt — Frontend

Giao diện React 19 + TypeScript + Vite + Tailwind CSS, gọi API Express của thư mục `server/`. Giao diện tiếng Việt, responsive cho điện thoại và máy tính.

## Chạy cục bộ

Backend phải đang chạy (xem [README backend](../server/README.md)). Sau đó:

```bash
cd client
npm ci
npm run dev        # http://localhost:5173
```

Mặc định frontend gọi `http://127.0.0.1:3001/api`. Muốn đổi, đặt `VITE_API_BASE_URL` trong `client/.env` theo mẫu `client/.env.example`, và thêm origin của frontend vào `CORS_ORIGINS` của backend. Biến `VITE_*` được đóng vào bundle công khai nên không chứa secret.

Build production:

```bash
VITE_API_BASE_URL=https://<api-domain>/api npm run build
```

Build từ chối khi thiếu URL API, khi URL trỏ tới localhost/IP nội bộ, hoặc khi không phải HTTPS (ngoại trừ `/api` cùng origin). Vercel tự build lại mỗi khi `main` thay đổi; xem [triển khai](../docs/deployment.md).

## Cấu trúc

| Thư mục           | Nội dung                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `src/pages/`      | Các trang người dùng; `src/pages/admin/` là trang quản trị                                                |
| `src/components/` | Thành phần dùng chung: layout, thẻ bài đăng, modal, gợi ý AI                                              |
| `src/lib/`        | Gọi API, xác thực, validate form, bản nháp, nén và tải ảnh, nhãn hiển thị                                 |
| `src/styles/`     | CSS toàn cục theo thứ tự nạp: `base`, `components`, `theme`, `handover`, `account`, `flows`, `responsive` |
| `src/content/`    | Nội dung tĩnh của trang chủ                                                                               |
| `scripts/`        | Kịch bản kiểm thử trình duyệt bằng Playwright                                                             |

## Màn hình chính

| Đường dẫn                                                               | Nội dung                                                                                              |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `/`                                                                     | Trang chủ: tìm kiếm nhanh, bài mới nhất, cách hoạt động                                               |
| `/kham-pha`                                                             | Tìm kiếm và lọc theo danh mục, địa điểm, thời gian, trạng thái                                        |
| `/dang-bai`                                                             | Đăng tin bị mất 3 bước / nhặt được 4 bước với câu hỏi xác minh, tự lưu bản nháp và tiến trình tải ảnh |
| `/do-vat/:id`                                                           | Chi tiết bài, gợi ý trùng khớp (thông tin + hình ảnh), gửi yêu cầu nhận đồ                            |
| `/do-vat/:id/sua`                                                       | Sửa bài của mình khi còn `OPEN`                                                                       |
| `/bai-dang-cua-toi`, `/yeu-cau-cua-toi`                                 | Bài của tôi, yêu cầu nhận đồ đã gửi và tiến trình bàn giao                                            |
| `/tin-nhan`                                                             | Nhắn tin riêng realtime                                                                               |
| `/thong-bao`, `/ho-so`, `/ho-so/cai-dat`, `/da-luu`, `/bao-cao-cua-toi` | Thông báo, tổng quan tài khoản, cài đặt, tin đã lưu và báo cáo vi phạm đã gửi                         |
| `/dang-nhap`, `/dang-ky`, `/quen-mat-khau`, `/dat-lai-mat-khau`         | Xác thực và đặt lại mật khẩu qua email                                                                |
| `/quan-tri/...`                                                         | Trang quản trị: thống kê, người dùng, bài đăng, yêu cầu nhận đồ, báo cáo, danh mục/địa điểm, nhật ký  |

## Kiểm thử

```bash
npm test               # unit tests (Vitest)
npm run typecheck      # kiểm tra kiểu TypeScript
npm run format:check   # kiểm tra định dạng Prettier
npm run test:browser   # kiểm thử trình duyệt trên Chrome
npm run test:responsive # 36 màn hình × 8 kích thước, API giả lập, không cần MySQL
```

Kiểm thử trình duyệt dựng MySQL tạm và backend thật, chỉ giả lập Cloudinary. Kịch bản chạy trên cả màn hình điện thoại và máy tính: đăng bài và tải ảnh (kể cả lỗi rồi thử lại), tìm kiếm, gợi ý, yêu cầu nhận đồ, chat, thông báo và trang quản trị. Cần Chrome hoặc Edge (`FINDIT_BROWSER_CHANNEL=msedge`); đặt `MYSQLD_PATH` nếu không tìm thấy MySQL. Ảnh chụp và log lưu trong `.cache/`, không commit.

Trên điện thoại (tối đa 760px), thanh điều hướng dưới có số tin nhắn chưa đọc; menu khu tài khoản mở rộng để truy cập đủ các mục desktop. Chat chuyển giữa danh sách và hội thoại, hỗ trợ hẹn lịch và bàn giao trong lịch sử tin nhắn, đồng thời điều chỉnh chiều cao theo vùng hiển thị khi bàn phím mở. Các màn hình dùng chung component và API với desktop. `src/styles/responsive.css` được nạp cuối để giữ bố cục mobile khi cập nhật các luồng tài khoản, đăng tin và nhận đồ.

`test:responsive` kiểm tra độ rộng 320, 360, 375, 390, 414, 768, 1024 và 1440px; kiểm tra tràn ngang, menu, bộ lọc, ảnh vuốt, câu hỏi xác minh, xem trước tin bị mất/nhặt được, gửi tin nhắn, hẹn lịch và điều hướng quản trị. Dữ liệu đều giả lập; kết quả không thay thế kiểm thử backend hay kiểm tra bàn phím trên điện thoại thật. Ảnh chụp và báo cáo lưu ở `presentation/screenshots/mobile-responsive/` tại gốc repository. Dùng `npm run test:responsive -- --quick` cho 3 độ rộng đại diện hoặc `--interactions-only` để chỉ kiểm tra thao tác.
