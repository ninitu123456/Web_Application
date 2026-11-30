**FindIt — sửa cấu trúc dock mobile sau phản hồi iPhone, 30/11/2026**

Nhánh: `fix/findit-mobile-visual-audit-20261130`. Bản đối chiếu lần này là `d763603`, tức implementation đã được báo PASS 582 phép đo, không phải baseline `aee62a6` của audit trước.

Người dùng xác nhận iOS **26.5.2**: lỗi ở chiều dọc, chiều ngang không bị. Sau commit `a3211bb`, người dùng báo còn bị che; ảnh gửi tiếp theo và câu trả lời xác nhận đã làm rõ vị trí cần sửa: **khối “12.500+ – Người dùng” bị hai ô hành động phía trên chồng vào**, không phải giao nhau giữa chính các box nav và scrollport. Lỗi hero này đã được tái hiện trực tiếp và sửa như phần cập nhật bên dưới. Chưa có xác nhận iPhone thật sau lần sửa hero.

**Cập nhật: đã xác định đúng lỗi hero trong ảnh người dùng**

`.hero-entry` có CSS `transition: transform 0.25s, box-shadow 0.25s`, đồng thời GSAP intro dùng `.from(..., { y:24, ... })` trên chính các card này. Trong bản dev local, sau khi intro kết thúc, cả hai card vẫn có inline/computed transform `translate(0px,24px)` và GSAP cache y=24px, trong khi `.hero-stats` đã về y=0. Margin 20px giữa wrapper `.hero-entries` và stats vẫn đúng, nhưng các card thật tràn xuống ngoài wrapper 24px: **20 − 24 = −4px**, tức chồng lên stats 4px. Đã tái hiện cùng hình dạng ảnh người dùng trên cả Chromium và WebKit ở 320/375/390/414/430px.

Phép đối chiếu chỉ bỏ riêng CSS transform transition trước lúc GSAP khởi tạo: card kết thúc ở y=0, khoảng cách khôi phục đúng 20px trên cả hai engine. Bản sửa áp dụng đúng thay đổi đó trong rule mobile `.hero-entry` ở `responsive.css`: `transition: box-shadow 0.25s`. GSAP tiếp tục điều khiển animation transform; shadow transition vẫn giữ. Không tăng margin, không dời stats, không đổi DOM, header, navigation, số thống kê hay CSS desktop.

[Regression mới](client/scripts/home-hero-spacing-check.mjs) đo `getBoundingClientRect()` của **từng card thật**, đối chiếu với top của stats ở mỗi animation frame trong 2,6 giây; có motion bật/tắt, reload, ngang → dọc và SPA quay lại Homepage. Bản baseline lấy CSS từ `a3211bb`. Không chèn CSS thay thế vào ảnh, không dùng probe tổng hợp cho kết quả này.

| Regression hero | Trước sửa | Sau sửa |
| --- | --- | --- |
| Tổng kịch bản Chromium + WebKit | 16/26 FAIL | 26/26 PASS |
| 16 kịch bản bật animation, gồm reload/rotation/SPA | Gap cuối −4px | Gap cuối 20px |
| 10 kịch bản reduced motion | PASS, gap 20px | PASS, gap 20px |
| Console error | 0 | 0 |

Bằng chứng: [before-results.json](presentation/screenshots/home-hero-spacing/before-results.json), [after-results.json](presentation/screenshots/home-hero-spacing/after-results.json), [WebKit trước](presentation/screenshots/home-hero-spacing/before-webkit-430-no-preference.png), [WebKit sau](presentation/screenshots/home-hero-spacing/after-webkit-430-no-preference.png). Ảnh là dữ liệu tổng hợp; không đưa ảnh riêng từ Downloads của người dùng vào Git.

Đã xem hai contact sheet đối chiếu trước/sau ở cả năm chiều rộng, cùng ảnh lớn 430px: [Chromium](presentation/screenshots/home-hero-spacing/comparison-chromium.png), [WebKit](presentation/screenshots/home-hero-spacing/comparison-webkit.png). Cả 26 kịch bản sau sửa có gap nhỏ nhất và gap cuối đều 20px. Lượt sửa hero hoàn tất thêm unit 22 file/154 test, typecheck, format, build và [responsive 324 tổ hợp](presentation/screenshots/home-hero-spacing/responsive-results.json), tất cả PASS; responsive overflow/console error 0. Build vẫn có cảnh báo chunk >500kB. [So pixel desktop guest 1440×900](presentation/screenshots/home-hero-spacing/desktop-comparison.json) có 0 channel khác nhau trên từng engine.

Các kiểm tra cũ mặc định reduced motion nên không kích hoạt xung đột này. Kiểm tra animation riêng trước đây chỉ xem how-card/opacity; bounding box `.hero-entries` vẫn để đúng margin 20px dù các card con đã tràn xuống 24px. Đây là nguyên nhân cụ thể của việc bỏ sót lỗi hero, khác với các diagnostic về dock ở phần lịch sử bên dưới.

Chạy: `npm.cmd run test:hero-spacing -- --baseline` (dự kiến exit 1), rồi `npm.cmd run test:hero-spacing` (exit 0). Dùng cùng `PLAYWRIGHT_BROWSERS_PATH` như hướng dẫn bên dưới.

Trên iPhone cần **tải lại trang** sau sửa: CSS HMR đơn thuần không xóa inline transform/cache của GSAP đã tạo trong phiên cũ. Chưa tuyên bố PASS trên iPhone thật trước khi người dùng kiểm tra lại.

**Lịch sử điều tra dock trước khi ảnh làm rõ lỗi hero**

**Điều tra và giới hạn kết luận root cause**

Đã kiểm tra bản local `http://192.168.100.41:5173`, không chỉ source trong Git. Vite đang phục vụ Layout có `.page-scroll`. Các tên `client/src/mobile.css`, `styles.css`, `v3.css` không tồn tại trong checkout này. CSS thực tế được import từ `main.tsx`: base, components, theme, handover, account, flows và responsive ở cuối.

Ở commit cũ, nav **đã** là sibling của vùng cuộn, `position:relative`, không phải `fixed`. Shell không có transform; `.page-scroll` có `overflow-y:auto`, `min-height:0`; `min-height:100vh` của theme đã được mobile override thành 0. Header còn `sticky` trong khi document không cần cuộn ở chiều dọc. Ở 390×844, cả Chromium và WebKit đo được content y=65..752, nav y=764..832, document scrollY=0. Xoay ngang rồi dọc trong headless cũng chưa tái hiện được chính hiện tượng chữ tiêu đề bị nav phủ trên iPhone. Vì vậy không thể trung thực kết luận rằng nguyên nhân là nav vẫn fixed hoặc khẳng định đã tái hiện chính xác lỗi iOS 26.5.2.

Đã xác nhận và sửa hai thiếu sót khác biệt với phép đo bounding box đơn thuần:

| Thiếu sót xác nhận được | Bằng chứng | Sửa |
| --- | --- | --- |
| Scrollport chưa sở hữu containing block | `.page-scroll` là `position:static`. Một con `position:absolute` không có ancestor positioned nằm bên trong có thể dùng initial containing block, thoát clipping và hit-test bên dưới scrollport. Regression chèn một probe 12×12 để chứng minh. Đây là diagnostic tổng hợp, **không phải** bằng chứng rằng `#how-title` vốn là absolute. | Cho `.page-scroll` `position:relative`, giữ `overflow-y:auto`, `min-height:0`, thêm `min-width:0`. |
| Chiều cao shell chỉ cập nhật qua resize | Replay có kiểm soát: thay `visualViewport.height` nhưng chỉ phát `scroll`, giữ layout viewport. Bản cũ giữ shell cao hơn vùng nhìn thấy và nav vượt visual bottom. Đây là stress test cho event ordering, **không phải** trace sự kiện lấy từ iPhone. | Đọc lại chiều cao tại visual viewport `resize` **và** `scroll`, window `resize`, `orientationchange`, `pageshow`; cleanup đầy đủ. |

Ngoại lệ clipping của absolutely positioned descendants được mô tả trong [CSS 2.2 Overflow and clipping](https://www.w3.org/TR/CSS22/visufx.html#overflow-clipping). Phân biệt layout/visual viewport và các sự kiện được mô tả trong [CSSOM View](https://www.w3.org/TR/cssom-view/#the-visualviewport-interface). Các nguồn này giải thích cơ chế; chúng không chứng minh một lỗi cụ thể của iPhone người dùng.

**Cấu trúc sau sửa**

```text
.app-bg: grid, height = visual viewport (fallback 100dvh)
  header       — hàng riêng, relative trên mobile
  .page-scroll — minmax(0,1fr), min-height:0, overflow-y:auto, relative
    main + footer
  .mobile-dock — hàng riêng, nền riêng, padding 12px + safe area
    nav        — normal flow, nguyên link/icon/unread badge
```

Grid có named areas cho cả ba hàng. Toàn bộ khoảng cách 12px, nav 68px và `max(12px, env(safe-area-inset-bottom))` thuộc hàng dock, không còn tách giữa margin của nav và padding của shell. Không thêm `overflow:hidden`, padding bù lớn, margin âm hay nâng z-index; bỏ z-index 20 không cần thiết của nav. Header mobile đổi sticky thành relative để không tham gia sticky positioning của document khi chuyển chế độ cuộn lúc xoay máy. Phần JSX và CSS Đăng nhập/Đăng ký không đổi.

Ở desktop, wrapper dock và page-scroll là `display:contents`, nav tiếp tục ẩn. Các vùng cuộn nội bộ có mục đích như lịch sử chat, danh sách hội thoại, bảng, dialog được giữ nguyên. Không thêm một scroller bọc toàn bộ page bên ngoài scroller hiện có. Không đổi AI Matching, API, RBAC, Claim/Handover hay gửi tin.

**Vì sao 582 phép đo cũ vẫn PASS**

- 576 tổ hợp chủ yếu kiểm tra trạng thái sau khi route tải xong, với các viewport rời rạc. Số lượng tổ hợp không tương đương kiểm tra mọi thời điểm của cuộn, toolbar và chuyển ngang → dọc.
- `content.bottom <= nav.top` chỉ chứng minh hai box không giao nhau. Nó không tự chứng minh mọi descendant đều nằm trong clipping/containing block của content.
- Các kiểm tra footer/CTA hit-test ở một số điểm không lấy mẫu toàn bộ dải dock trong quá trình đi qua section.
- Mô phỏng visual viewport cũ luôn phát `resize`; không có replay chỉ phát `scroll` để kiểm tra shell giữ chiều cao cũ.
- Có kiểm tra xoay chat và animation riêng, nhưng chưa có chuỗi Homepage cuộn document ở landscape → chuyển về scroller ở portrait → toolbar đổi chiều cao.
- Full-page screenshot cũ tạm mở rộng scrollport bằng screenshot stylesheet. Nó hữu ích để xem nội dung, không phải bằng chứng về clipping của viewport thực. Ảnh của bộ dock mới đều là viewport screenshot, không thêm CSS, không ẩn nav/header, không mở rộng vùng cuộn.
- Playwright WebKit trên Windows không có Safari iOS, toolbar hệ thống và async compositing của iPhone. PASS ở đó không loại trừ lỗi chỉ có trên thiết bị thật.

**Regression và ảnh mới**

[Harness](client/scripts/mobile-dock-regression.mjs) chạy Chromium và WebKit, touch/mobile, 320×700, 375×812, 390×844, 430×932. Mỗi tổ hợp có 53 phép đo, tổng cộng 424. Fixture HTTP cùng origin, guest/USER/ADMIN riêng; không gọi production API và không lọc console error.

Mỗi tổ hợp chụp Homepage đầu trang, tiêu đề vừa đi vào vùng nhìn, tiêu đề ở phía trên, giữa section, cuối trang, sau ngang → dọc, layout viewport thu 100px, visual-only scroll replay và khôi phục. Ngoài ra có 25 vị trí cuộn quanh section; Explore, Item Details, Chat, Profile ở đầu/giữa/cuối và visual viewport đổi; Claim dialog và Admin nhật ký. Animation bật; ảnh tiêu đề/giữa section chờ reveal hoàn tất.

Phép đo dùng `getBoundingClientRect`, `visualViewport.height/offsetTop/scale`, document scroll, scrollTop, intersection content/header/nav/dock và `elementsFromPoint` trên toàn dải từ cuối scrollport qua dock, kể cả khoảng hở và góc bo. Dialog top-layer được loại khỏi kiểm tra rò nội dung vì nó chủ động phủ navigation. Probe absolute chỉ tồn tại trong diagnostic riêng và được xóa ngay, không có trong ảnh hay source ứng dụng.

Ảnh và JSON: [mobile-dock-regression](presentation/screenshots/mobile-dock-regression/). `before-*` được load bằng `git show d763603:...` qua Vite plugin, không checkout đè source. Lượt đầu trước sửa đã ghi 41 lỗi geometry/containment trong 424 phép đo, console error 0. Sau đó harness thêm thời gian chờ reveal cho ảnh và chờ resize native kết thúc trước replay, để tránh một resize đến muộn vô tình sửa chiều cao của baseline. Lượt cuối cùng dùng cùng harness cho cả hai phía:

| Kiểm tra | Trước `d763603` | Sau sửa |
| --- | --- | --- |
| Regression mới Chromium + WebKit | **48/424 FAIL**, exit 1 | **424/424 PASS**, exit 0 |
| Replay visual viewport / scroll-only | 40 FAIL | 0 FAIL |
| Probe con absolute thoát scrollport | 8 FAIL | 0 FAIL |
| Console error | 0 | 0 |

JSON gốc: [before-results.json](presentation/screenshots/mobile-dock-regression/before-results.json), [after-results.json](presentation/screenshots/mobile-dock-regression/after-results.json). Không tính 48 lỗi này là 48 lần tái hiện tiêu đề bị che trên iPhone; chúng thuộc hai loại kiểm tra xác định bên trên.

Đã xem toàn bộ 216 viewport screenshot sau sửa qua tám contact sheet Chromium/WebKit × bốn chiều rộng, cùng ảnh lớn riêng của how-entry/title/middle, sau xoay và scroll-only resize. Nội dung được cắt tại mép scrollport, có dải dock riêng phía dưới; không thấy chữ/card/button thuộc trang đi vào dải đó trong các ảnh này. Claim là native dialog top-layer nên chủ động phủ một phần navigation. Header guest giữ Đăng nhập/Đăng ký.

| Chiều rộng | Tiêu đề khi đi vào vùng nhìn | Sau ngang → dọc | Sau visual-only replay |
| --- | --- | --- | --- |
| 320 | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-320-how-entry.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-320-rotated-portrait.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-320-toolbar-scroll-only.png) |
| 375 | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-375-how-entry.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-375-rotated-portrait.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-375-toolbar-scroll-only.png) |
| 390 | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-390-how-entry.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-390-rotated-portrait.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-390-toolbar-scroll-only.png) |
| 430 | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-430-how-entry.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-430-rotated-portrait.png) | [ảnh](presentation/screenshots/mobile-dock-regression/after-webkit-430-toolbar-scroll-only.png) |

Các ảnh `toolbar-scroll-only` vẫn giữ kích thước cửa sổ gốc, trong khi visual viewport được mô phỏng thấp hơn 100px. Phần trống phía dưới vùng mô phỏng không phải khoảng trắng quan sát trên iPhone thật.

Trong 416 phép đo có nav, khoảng cách content → nav nhỏ nhất là **12px**; giao nhau content → dock lớn nhất **0px**; document scrollY lớn nhất **0**; số mẫu có nội dung hit-test dưới scrollport **0**; nav ngoài visual viewport **0**. Xem [geometry-summary.json](presentation/screenshots/mobile-dock-regression/geometry-summary.json). Ví dụ 390×844: content kết thúc ở y=752, dock bắt đầu y=752, nav y=764..832. Dock sở hữu cả vùng đệm, không đặt nav phủ trên content.

**Các kiểm tra hoàn tất trên source sau sửa**

| Lệnh | Kết quả quan sát |
| --- | --- |
| `npm test` trong client | 22 file, 154 test PASS |
| `npm run typecheck` | PASS |
| `npm run format:check` | PASS |
| `VITE_API_BASE_URL=/api npm run build` | PASS, exit 0; vẫn có cảnh báo chunk >500kB |
| `npm run test:responsive` | 324 tổ hợp PASS, tương tác PASS, overflow 0, console error 0 |
| `npm run test:mobile-final` | 582 phép đo PASS (291/engine), 16 nhóm tương tác PASS, console error 0 |
| `npm run test:mobile-dock -- --baseline` | 48/424 FAIL như dự kiến trên d763603, console error 0 |
| `npm run test:mobile-dock` | 424/424 PASS, console error 0 |
| Desktop guest 1440×900 so với d763603 | 0 channel pixel khác nhau, cả Chromium và WebKit |

Bằng chứng: [matrix-results.json](presentation/screenshots/mobile-dock-regression/matrix-results.json), [responsive-results.json](presentation/screenshots/mobile-dock-regression/responsive-results.json), [desktop-comparison.json](presentation/screenshots/mobile-dock-regression/desktop-comparison.json). So pixel desktop chỉ áp dụng viewport guest này; các route/trạng thái còn lại được kiểm tra runtime/geometry trong ma trận, không phải mọi trạng thái desktop đều được so pixel. Kết quả mới được lưu riêng; ảnh/JSON lịch sử của `mobile-final-audit` đã được giữ nguyên.

**File thay đổi**

| File | Thay đổi |
| --- | --- |
| `client/src/components/Layout.tsx` | Wrapper dock, thêm các sự kiện đồng bộ viewport. Giữ nguyên markup auth và các NavLink/badge. |
| `client/src/styles/components.css` | Wrapper desktop display:contents; bỏ margin và z-index của nav mobile. |
| `client/src/styles/responsive.css` | Named grid areas, header relative, scrollport relative/min-width:0, dock sở hữu padding/safe area. |
| `client/scripts/mobile-dock-regression.mjs` | Baseline d763603, 424 phép đo + viewport screenshots, fixture độc lập. |
| `client/package.json` | Lệnh `test:mobile-dock`. |
| `MOBILE_FINAL_AUDIT.md` | Đánh dấu kết luận trước chưa được xác nhận trên iPhone và dẫn tới báo cáo bổ sung. |
| `MOBILE_DOCK_REGRESSION.md`, `presentation/screenshots/mobile-dock-regression/` | Báo cáo, JSON và ảnh mới; giữ nguyên chứng cứ cũ. |

Chạy lại bằng PowerShell:

```powershell
cd client
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Split-Path -Parent $PWD.Path) '.cache/playwright-browsers'
npm.cmd run test:mobile-dock -- --baseline # dự kiến exit 1 trên d763603
npm.cmd run test:mobile-dock
```

Không có iPhone kết nối với môi trường kiểm thử. Cuộn được điều khiển bằng scrollTop; không tái tạo quán tính ngón tay và compositor Safari iOS. Replay visual viewport không mô phỏng toolbar/keyboard hệ điều hành hay mọi pan/zoom. `elementsFromPoint` kiểm tra hit-test, không phát hiện được mọi lỗi vẽ của compositor. Kết luận hoàn tất trên iPhone vẫn phải dựa trên lần kiểm tra lại thiết bị thật.

Không push, merge hoặc deploy; không sửa dữ liệu production. Giữ nguyên `research/`, thư mục/zip mobile-responsive của người dùng và các thay đổi đã có trước lượt này. Build warning về bundle không được xử lý trong phạm vi sửa dock.
