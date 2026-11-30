**FindIt — kiểm tra giao diện mobile, ngày 30/11/2026**

**Cập nhật theo ảnh thiết bị thật:** Người dùng đã làm rõ vị trí overlap là khối “12.500+ – Người dùng” với hai ô hành động phía trên. Đã tái hiện card dịch xuống 24px do CSS transform transition xung đột GSAP, chồng vào margin 20px; bản sửa mobile khôi phục gap 20px, regression 26/26 PASS. Xem [nguyên nhân và kết quả mới nhất](MOBILE_DOCK_REGRESSION.md) cùng [ảnh hero trước/sau](presentation/screenshots/home-hero-spacing/). Kết quả 582 phép đo dưới đây là lịch sử của audit trước, không phải xác nhận PASS trên iPhone thật sau sửa.

Nhánh: `fix/findit-mobile-visual-audit-20261130`. Base: `aee62a673c6b7e8bd389b47f4fb61e4fa09d3412`.

Commit giao diện: `419a5df` — `fix(ui): isolate mobile navigation and improve viewport layouts`. Báo cáo, harness và ảnh được lưu trong commit kiểm thử tiếp theo trên cùng nhánh.

**Base và bảo toàn Git**

Đã fetch origin trước khi tạo nhánh. `origin/main` ở `aee62a6`, đã chứa mobile polish `5678430` và Mutual Handover `bad6fff`. Nhánh CORe50 remote còn ba commit ngoài main (`f314f02`, `9505aee`, `be1aef2`), chủ yếu nghiên cứu/CI; không cần đưa vào bản sửa giao diện. Không cherry-pick, reset, clean, push, merge hay deploy. `research/` và ảnh có sẵn ngoài thư mục audit mới được giữ nguyên.

Đối chiếu production chỉ đọc tại `https://findit.io.vn`, Chromium 390×844: HTTP 200, header không hiển thị link đăng nhập, bottom nav có computed position `fixed`. Mọi request ngoài GET/HEAD/OPTIONS bị chặn trong bước này. Ảnh production chỉ nằm trong `.cache/`, không đưa vào Git. Bằng chứng được commit bên dưới dùng dữ liệu tổng hợp cục bộ.

**Nguyên nhân và thay đổi**

| Vấn đề | Nguyên nhân | Cách sửa |
| --- | --- | --- |
| Bottom nav phủ lên nội dung, đặc biệt CÁCH HOẠT ĐỘNG | Nav `fixed` ngoài normal flow; main/footer/chat/toast dùng nhiều khoảng chừa 88/96/100/104px; homepage bỏ padding main. Z-index nav 45 còn cao hơn stacking context header 40. Padding cuối trang không ngăn nội dung ở giữa trang đi xuyên sau nav. | Trên màn hình ≤760px, shell dùng grid với ba hàng: header, `.page-scroll` và dock. Main/footer cuộn trong hàng giữa; nav có hàng riêng 68px, cách nội dung 12px; safe bottom là `max(12px, env(safe-area-inset-bottom))`. Bỏ các padding bù trùng lặp. Không thêm `overflow:hidden` để che lỗi. |
| Guest khó tìm Đăng nhập | CSS responsive chủ động đặt `display:none` cho nút secondary ở header. | Hiển thị cả Đăng nhập/Đăng ký; cân lại khoảng cách, kích thước logo và padding tại 320–380px; link vẫn trỏ `/dang-nhap` và `/dang-ky`, touch target cao ≥44px. |
| Chat mất chỗ khi xoay ngang hoặc mở bàn phím | Toolbar hẹn lịch chiếm thêm một hàng; vùng chat phụ thuộc visual viewport, vị trí nav và header. | Shell theo `visualViewport.height`, fallback `100dvh`; chat theo dõi cả resize dock và scroll nội dung. Khi vùng chat ngắn, nút lịch thành icon 44×44 có accessible name; phần đầu hội thoại, nhập tin và gửi cùng hiển thị. |
| Modal có thể vượt vùng nhìn thấy khi chỉ visual viewport co lại | Giới hạn bằng `100dvh` và căn giữa theo layout viewport không đủ cho keyboard của Safari. | Modal mobile neo phía trên safe area, giới hạn chiều cao theo visual viewport, cuộn bên trong; native dialog vẫn ở top layer. Claim/Handover không đổi business logic. |
| Nút Gửi yêu cầu xuống nhiều dòng tại 320px | Hai nút footer chia đôi chiều rộng trong khi padding hai bên và icon vẫn lớn. | Nút Hủy dùng chiều rộng theo nội dung; nút gửi nhận phần còn lại, giảm padding mobile, giữ nhãn trên một dòng. |
| Nhật ký quản trị thành cột chữ hẹp | Hàng flex đồng thời chứa icon, câu mô tả, thời gian và nút mở chi tiết; câu mô tả bị co quá mức nhưng không gây document overflow. | Grid mobile ba cột 40px / nội dung / 44px; thời gian xuống hàng dưới nội dung. Kiểm tra chiều rộng câu mô tả ≥100px ở 320px. |
| Thông báo dài thành cột chữ hẹp | Flex wrap chưa đảm bảo phần chữ có chiều rộng đủ khi icon, thời gian và nút đánh dấu đã đọc cùng chiếm chỗ. | Grid mobile đặt thời gian dưới phần chữ, icon 32px, nút đánh dấu 44px; kiểm tra phần chữ ≥100px và hit-test nút. |
| Menu, toast và keyboard focus | Dropdown giới hạn bằng viewport tĩnh; hai menu có thể mở đồng thời; Escape ở account menu chưa trả focus; toast fixed có thể nằm dưới keyboard khi layout viewport không đổi. | Menu dùng visual viewport; mở menu này đóng menu kia; Escape trả focus về nút account. Toast tính dock, safe area và chênh lệch layout/visual viewport; nút đóng ≥44px. |
| WebKit console warning | Meta viewport dùng `interactive-widget`, WebKit bỏ qua và ghi lỗi console. | Bỏ thuộc tính này; phần mềm xử lý viewport thông qua visualViewport thay thế. |

Đổi scrolling container cũng được xử lý ở scroll reset khi đổi route và GSAP ScrollTrigger của homepage. Animation được kiểm tra với `prefers-reduced-motion: no-preference`, ngoài ma trận giảm chuyển động. Desktop dùng `.page-scroll { display: contents }` để giữ bố cục hiện tại. Không thay thuật toán AI Matching, API, quyền truy cập hoặc quy trình Claim/Handover.

**Route và viewport**

Inventory dùng chung: [mobile-audit-routes.mjs](client/scripts/mobile-audit-routes.mjs), đối chiếu router [main.tsx](client/src/main.tsx).

Đã duyệt TypeScript JSX AST của router: 33 pattern route, 36 route/trạng thái trong inventory, không có pattern nào thiếu đại diện kiểm thử.

| Nhóm | Route/trạng thái thực sự truy cập |
| --- | --- |
| Public | `/`, `/kham-pha`, `/do-vat/2`, `/gioi-thieu`, `/lien-he`, `/dang-bai/tim-truoc`, `/khong-ton-tai` |
| Authentication | `/dang-nhap`, `/dang-ky`, `/quen-mat-khau`, `/dat-lai-mat-khau` |
| User | `/do-vat/1` (AI Matching), `/dang-bai`, `/do-vat/1/sua`, `/bai-dang-cua-toi`, `/da-luu`, `/ho-so`, `/ho-so/cai-dat`, `/yeu-cau-cua-toi`, `/do-vat/3?tab=claims`, `/tin-nhan`, `/tin-nhan?hoi-thoai=1`, `/thong-bao`, `/bao-cao-cua-toi` |
| Admin | `/quan-tri`, `/quan-tri/bai-dang`, `/quan-tri/bai-dang/2`, `/quan-tri/nguoi-dung`, `/quan-tri/nguoi-dung/2`, `/quan-tri/claims`, `/quan-tri/bao-cao`, `/quan-tri/bao-cao/1`, `/quan-tri/nhat-ky`, `/quan-tri/danh-muc-dia-diem`, `/quan-tri/lien-he`, `/quan-tri/khieu-nai` |

Ma trận 36 route/trạng thái × 8 viewport × 2 engine: 320×700, 360×800, 375×812, 390×844, 414×896, 430×932, 768×1024, 1440×900. Guest, USER và ADMIN có browser context riêng; user không có quyền admin và guest truy cập trang bảo vệ cũng được kiểm tra. Đây là phân vai phù hợp từng route, không phải mọi route đều được chạy dưới cả ba vai trò.

Ngoài ma trận: xoay sáu kích thước phone, viewport thực thu xuống 420px, mô phỏng riêng visualViewport 420px khi layout viewport không đổi, safe bottom giả lập 34px, loading/empty/error/AI processing, nội dung dài, LOST/FOUND nhiều bước, validation, drawer admin, menu account, back navigation, keyboard focus, toast và animation.

**Kiểm chứng và kết quả**

Lượt audit đầy đủ cuối kết thúc thành công: 582 phép đo (576 tổ hợp route/viewport/engine và 6 lần kiểm tra homepage riêng), 16 nhóm tương tác, console error 0. Mỗi engine hoàn tất 291 phép đo. Đã kiểm tra trực quan ảnh sau sửa, không chỉ dựa trên exit code.

| Lệnh/bộ kiểm tra | Kết quả đã quan sát |
| --- | --- |
| `npm test` trong client | 22 file, 154 test PASS |
| `npm run typecheck` | PASS |
| `npm run format:check` | PASS |
| `VITE_API_BASE_URL=/api npm run build` | PASS; còn cảnh báo kích thước chunk >500kB |
| `npm run test:responsive` với thư mục ảnh riêng | 324 tổ hợp route/viewport PASS, tương tác PASS, overflow 0, console error 0 |
| `npm run test:mobile-final -- --interactions-only` | Chromium và WebKit: 16 nhóm tương tác PASS, console error 0 |
| `npm run test:mobile-final` đầy đủ | Chromium 291 phép đo PASS; WebKit 291 phép đo PASS; 16 nhóm tương tác PASS; console error 0 |
| `npm run test:handover` | 32 tổ hợp vai trò/trạng thái/viewport PASS, duplicate submit, refresh, lỗi/retry, dispute, legacy, permissions, chat |
| `npm run test:browser` | 19 test PASS trên MySQL tạm cô lập và HTTP API thật; có registration/upload/claims/handover/RBAC, không dùng DB production |

Bộ browser cũ ghi `unexpectedHttp: 0`, `unexpectedConsole: 0`, và loại 23 lỗi socket của harness theo cơ chế có sẵn; bản sửa không thay cơ chế đó. Bộ audit mới giữ kiểm tra console riêng, không lọc lỗi console của các context kiểm tra route/tương tác thông thường.

Chạy lại tại workspace này bằng PowerShell:

```powershell
cd client
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Split-Path -Parent $PWD.Path) '.cache/playwright-browsers'
npm.cmd run test:mobile-final
npm.cmd run test:mobile-final -- --baseline
$env:VITE_API_BASE_URL = '/api'
npm.cmd run build
```

Cache browser không được commit. Với máy khác cần cài Chromium/WebKit bằng Playwright trước, hoặc đặt biến trên vào cache đã cài tương ứng.

Audit mới kiểm tra bounding rect header, scroller, nav; scroller kết thúc phía trên nav; link cuối footer và copyright cuộn lên trên dock. Các CTA, nút dialog và composer dùng `elementFromPoint` để xác nhận không bị che, rồi có click thật cho navigation/gửi tin/mở và đóng dialog. Chat ngang còn kiểm tra phần đầu hội thoại; modal được kiểm tra cả bounding box và cuộn tới từng nút. Không chỉ dựa vào `scrollWidth`.

Desktop: ảnh guest header 1440×900 trước/sau có 0 channel pixel khác nhau trên từng engine; xem [desktop-comparison.json](presentation/screenshots/mobile-final-audit/desktop-comparison.json). Ảnh full-page và các trang admin/detail/profile cũng được lưu để xem lại. Điều này không có nghĩa mọi trạng thái desktop đều được so pixel; các route còn lại có kiểm tra runtime/geometry.

**Thay đổi test harness và lý do**

- Fixture bổ sung tham số `role`, giữ mặc định ADMIN để không đổi các bộ cũ. Bộ mới dùng USER/ADMIN tách biệt.
- [mobile-audit-fixture-server.mjs](client/scripts/mobile-audit-fixture-server.mjs) dùng lại DTO/session fixture hiện có, phục vụ trên HTTP cùng origin qua middleware Vite chỉ trong script kiểm thử. WebKit từng báo access-control khi fetch bị document navigation hủy, xuất hiện với cả interception lẫn HTTP thật. Harness dùng HTTP và chờ network idle trước document navigation/reload/đóng context; SPA navigation/back vẫn được tương tác thật. Không thêm bộ lọc console error. Lỗi HTTP 503 ở kịch bản error là phản hồi được chủ động tạo để kiểm tra giao diện phục hồi.
- Bộ responsive cũ dùng chung inventory, bổ sung 430px, nhận thư mục output riêng và dùng Chromium bundled nếu không chọn channel. Ảnh trước đó của người dùng không bị ghi đè.
- Handover harness cũ kỳ vọng badge `0/2 bên xác nhận`, heading và item summary trên card account. Card embedded hiện tại đã bỏ các phần lặp này từ trước bản sửa. Harness kiểm tra đủ hai participant, số lượng và danh tính từng bên có class `confirmed`; vẫn kiểm tra duplicate click, kết quả hoàn tất, lỗi 409, quyền và refresh. Summary vẫn kiểm tra chiều rộng khi có; từng participant phải không overflow.
- Baseline được load trực tiếp bằng `git show aee62a6:...` qua Vite plugin, không checkout đè file đang sửa. Nó không phải ảnh chụp iPhone của người dùng.
- Heading của một số trang admin xuất hiện trước khi API trả nội dung. Audit chờ spinner/skeleton kết thúc trước khi đo route thông thường, và decode ảnh trước khi screenshot; trạng thái loading vẫn được chụp riêng có chủ đích.

**Ảnh và dữ liệu minh chứng**

Thư mục mới: [mobile-final-audit](presentation/screenshots/mobile-final-audit/). Mỗi engine có bộ `before-*` và `after-*` riêng. JSON ghi lại phép đo, engine, role và route: [before-results.json](presentation/screenshots/mobile-final-audit/before-results.json), [after-results.json](presentation/screenshots/mobile-final-audit/after-results.json).

| Khu vực | Trước | Sau |
| --- | --- | --- |
| Homepage 320px | [before](presentation/screenshots/mobile-final-audit/before-webkit-home-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-home-320.png) |
| Homepage 390px | [before](presentation/screenshots/mobile-final-audit/before-webkit-home-390.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-home-390.png) |
| Header guest 320px | [before](presentation/screenshots/mobile-final-audit/before-webkit-guest-header-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-guest-header-320.png) |
| CÁCH HOẠT ĐỘNG + dock | [before](presentation/screenshots/mobile-final-audit/before-webkit-how-title-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-how-title-320.png), [thẻ cuối](presentation/screenshots/mobile-final-audit/after-webkit-how-last-320.png) |
| Claim modal 320px | [before](presentation/screenshots/mobile-final-audit/before-webkit-claim-modal-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-claim-modal-320.png) |
| Handover modal 320px | [before](presentation/screenshots/mobile-final-audit/before-webkit-handover-modal-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-handover-modal-320.png) |
| Chat + logged-in nav | [before](presentation/screenshots/mobile-final-audit/before-webkit-chat-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-chat-320.png), [keyboard](presentation/screenshots/mobile-final-audit/after-webkit-chat-visual-keyboard-320.png), [ngang](presentation/screenshots/mobile-final-audit/after-webkit-chat-landscape-320.png) |
| Nhật ký admin | [before](presentation/screenshots/mobile-final-audit/before-webkit-activity-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-activity-320.png) |
| Thông báo dài | [before](presentation/screenshots/mobile-final-audit/before-webkit-notifications-320.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-notifications-320.png) |
| Toast | Offset fixed theo viewport cũ | [after](presentation/screenshots/mobile-final-audit/after-webkit-toast-320.png), [keyboard](presentation/screenshots/mobile-final-audit/after-webkit-toast-visual-keyboard-320.png) |
| Desktop 1440px | [before](presentation/screenshots/mobile-final-audit/before-webkit-guest-header-1440.png) | [after](presentation/screenshots/mobile-final-audit/after-webkit-guest-header-1440.png) |

Đã đọc ảnh baseline và ảnh sau sửa, gồm toàn bộ 36 trang Chromium và WebKit 320px qua contact sheet, ảnh riêng header/home/how, Claim/Handover, chat bình thường/keyboard/ngang, thông báo, nhật ký admin và desktop. Bộ WebKit cuối đã được xem lại khi nội dung tải xong. Các ảnh `route-*`/`home-*` full-page mở rộng riêng vùng cuộn bằng screenshot stylesheet để ghi toàn bộ nội dung; ảnh viewport `how-*`, `guest-header-*`, chat, toast và dialog dùng layout thật, không ẩn nav/header. Không dùng full-page đã mở rộng để chứng minh geometry của dock.

**File thay đổi và giới hạn**

Source: `client/index.html`, `src/components/Layout.tsx`, `src/main.tsx`, `src/pages/HomePage.tsx`, `src/pages/MessagesPage.tsx`, `src/pages/admin/admin.css`, `src/styles/components.css`, `src/styles/responsive.css`, `src/styles/flows.css`, `src/styles/account.css`.

Kiểm thử: `client/package.json`, `scripts/mobile-fixtures.mjs`, `scripts/mobile-responsive-check.mjs`, `scripts/handover-check.mjs`, `scripts/mobile-final-audit.mjs`, `scripts/mobile-audit-routes.mjs`, `scripts/mobile-audit-fixture-server.mjs`. Các đường dẫn `src/` và `scripts/` trong hai đoạn này nằm dưới `client/`.

WebKit 27.2 và Chromium 156 chạy headless trên Windows với viewport/touch mô phỏng. Không có iPhone thật; không chạy Safari iOS hệ điều hành thật, bàn phím hệ thống thật hay thanh địa chỉ Safari thật. Safe area 34px và visual-only resize là mô phỏng có kiểm soát. Chưa thể khẳng định mọi biến thể pan/zoom/keyboard của thiết bị thật. Không chỉnh UI trình duyệt bằng CSS website. Cần xác nhận thêm trên iPhone khi có thiết bị.

Ảnh `visual-keyboard-*` giữ kích thước cửa sổ gốc và mô phỏng visual viewport cao 420px. Phần bên dưới vùng này không có hình bàn phím hệ thống; đó là giới hạn của mô phỏng, không phải khoảng trắng quan sát được trên iPhone thật.

Không dùng dữ liệu production để tạo Claim hoặc bàn giao. Build còn cảnh báo bundle lớn đã nêu; tối ưu bundle không thuộc phạm vi bản sửa này. Production chưa nhận thay đổi vì chưa push/deploy.
