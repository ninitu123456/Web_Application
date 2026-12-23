# Kiểm chứng source FindIt — 20/12/2026

## Bổ sung: khắc phục R1-LOGOUT-001 — 20/12/2026

Phần bổ sung này ghi nhận lượt kiểm chứng mới sau khi người dùng cho phép sửa riêng Logout. Các bảng bên dưới là lịch sử của lượt chuẩn bị source trước đó; mục Playwright NOT RUN trong bảng cũ không áp dụng cho lượt R1 này.

**Nguyên nhân:** BrowserRouter của phiên bản React Router đang cài cập nhật location qua `startTransition`, trong khi `logout()` xóa auth state ở ưu tiên đồng bộ. Protected có thể render trên location cũ với identity đã xóa và điều hướng về `/dang-nhap?next=...` trước khi điều hướng `/` hoàn tất. Regression mới đã tái hiện lỗi cho cả USER và ADMIN trên bản trước sửa.

**Sửa tối thiểu:** hai nút Logout trong `client/src/components/Layout.tsx` và `client/src/pages/admin/AdminLayout.tsx` đưa `logout()` cùng `navigate("/", { replace: true })` vào một `startTransition`. Không sửa AuthProvider, Protected, API session, JWT server, database, schema, migration, seed, dependency hoặc lockfile. Thêm `client/scripts/logout-regression.mjs`, được gọi bởi harness R1 trên website/backend/MySQL thật. Bộ lọc `scripts/package-source.ps1` thêm tường minh script regression chưa commit để ZIP source có test này.

| Kiểm tra mới thực sự đã chạy | Kết quả |
| --- | --- |
| Frontend `npm test` | **154/154 PASS**, 22 file; đây là bộ frontend hiện có, không cộng thêm regression browser vào số unit |
| Frontend `npm run typecheck` | PASS |
| Frontend production build | PASS: `npm run build -- --configLoader native --outDir <workspace-minh-chứng> --emptyOutDir`; mode production, VITE_API_BASE_URL=`https://api.example.com/api`, không bật test fixture |
| Định dạng ba file frontend được sửa/thêm | PASS |
| Hai integration suite liên quan | **28/28 theo bộ đếm Node (gồm test cha)**: workflow 22, admin-actor 6; không skip |
| Harness R1: TC-R1-19, 21, 22, 23, 24 | **5/5 PASS**, 11 nhóm assertion; MySQL tạm, HTTP thật, Chromium thật |
| Regression Logout riêng | USER 3/3 và ADMIN 3/3 PASS; navigation chỉ đi `/`, không qua login; session bị xóa, route bảo vệ vẫn chuyển về login khi truy cập lại |
| JWT sau logout | JWT giữ riêng vẫn trả 200 ở GET /api/users/me; không token trả 401. Giữ nguyên client-only logout, không tuyên bố server revocation |

Lượt browser/API sau sửa: 2026-12-20T06:53:11.879Z → 2026-12-20T06:53:34.934Z (UTC). Ảnh website chụp thật và log trước/sau nằm trong workspace PTTKHTTT `R1-Final-Evidence-v2-20261220/`, được bàn giao bằng `FindIt_R1_Final_Evidence_v2.zip`. `FindIt_R1_Final_Evidence.zip` trước sửa được giữ nguyên; log/ảnh regression trước sửa nằm ở `before-fix-run/`. Lượt trước sửa có FAIL có chủ đích, không diễn giải chúng thành kết quả sau sửa.

Frontend production build dùng URL HTTPS mẫu để kiểm tra biên dịch; không deploy hoặc kiểm chứng API tại URL đó. Vite vẫn có cảnh báo chunk >500 kB như trước. Không chạy lại toàn bộ 376 unit/391 integration test trong lượt Logout này; các con số đó ở bảng cũ là lịch sử.

Sau khi các kiểm tra trên đạt, làm mới `../FindIt-source.zip` từ working tree hiện tại theo cùng bộ lọc source cũ và thêm regression script; bảo tồn ZIP cũ ở workspace PTTKHTTT trước khi thay. Không đưa .env thật, node_modules, dist/cache, log, browser profile, bằng chứng PTTKHTTT hoặc ZIP lồng vào source ZIP. Tạo mới archive và xác minh tên entry duy nhất cùng hash nội dung từng entry; không cập nhật kiểu append. Không commit/push.


Phạm vi: **Web_Application_New**, theo xác nhận của người dùng. Chỉ sửa nhỏ để chuẩn bị source nộp môn Phân tích thiết kế hệ thống thông tin. Không commit/push, không sửa lịch sử Git hoặc license, không thay đổi schema/migrations, không triển khai và không kết nối database production.

## Thành viên hiện tại

| Thành viên | MSSV | Phân công |
| --- | --- | --- |
| Lương Quốc Đạt | 24520273 | R1: User Management & Authentication |
| Trần Lê Minh Vũ | 24522044 | R2: Lost & Found Management |
| Đoàn Phương Minh | 24521054 | R3: Search & AI Matching |
| Lâm Tiến Hưng | 24520594 | R4: Communication & Notification |

Đã rà tên có dấu, không dấu và MSSV trong source và tài liệu, kể cả file ẩn và nội dung untracked ngoài dependency/cache. README đã thay nhóm cũ bằng bốn thành viên. Địa chỉ hỗ trợ mặc định trong `StaticPages.tsx` và mẫu cấu hình client chuyển sang MSSV của người phụ trách R1. Không đổi bố cục giao diện hoặc quy trình nghiệp vụ.

Phát hiện thêm tài liệu thuyết trình môn cũ trong `presentation/final-defense/` (untracked từ trước). Giữ nguyên bản gốc, thêm `ARCHIVE-NOT-SUBMISSION.md` để phân biệt attribution/người thuyết trình lịch sử với thành viên hiện tại. Thư mục đó và research untracked không nằm trong ZIP nộp source. Không sửa Git history, URL repository gốc hoặc dữ liệu rehearsal để gán cho nhóm mới.

## Kiểm thử trước và sau

Môi trường: Windows, Node.js 24.21.0. Lệnh PowerShell dùng `npm.cmd`.

| Kiểm tra | Trước sửa, chạy lại | Sau sửa |
| --- | --- | --- |
| `npm test` — backend | 205/205 PASS | 206/206 PASS |
| `npm test` — authentication | 7/7 PASS | 7/7 PASS |
| `npm test` — database unit | 9/9 PASS | 9/9 PASS |
| `client`: `npm test` | 154/154 PASS | 154/154 PASS |
| Tổng bốn bộ unit/HTTP | 375/375 PASS | **376/376 PASS**, không skip |
| `npm run test:integration:isolated` | Không chạy baseline riêng | **391/391 PASS**, không skip |
| `client`: `npm run typecheck` | Không chạy baseline riêng | PASS |
| `client`: `npm run format:check` | Không chạy baseline riêng | PASS |
| `client`: `npm run build` | Không chạy baseline riêng | PASS với URL HTTPS mẫu |
| `npm run db:inventory` | Chưa có lệnh | PASS: source/SQL/migrations khớp |
| Coverage unit thực tế (`node server/scripts/test-coverage.js unit coverage/submission-20261220`) | Không chạy baseline riêng | PASS: 222/222 backend/auth/database, 0 skip; đủ 4 report và 48 raw V8 files |
| Smoke Transformers.js/ONNX/sharp | Không chạy baseline riêng | PASS: import native, Tensor, encode PNG và decode qua Transformers.js |
| Playwright/browser, inference CLIP thật, dịch vụ cloud thật | NOT RUN | NOT RUN trong lượt này |
| Kiểm chứng MySQL do thành viên khác giữ | NOT RUN | NOT RUN: không được cung cấp database và không kết nối production |

Backend tăng một test: thiếu `.git` phải từ chối đọc SHA, collect và merge trước khi tạo artifacts. Không xóa hoặc bỏ qua test nào trong checkout Git.

Coverage unit là chạy lại 222 test backend/auth/database dưới V8/c8, không phải 222 test mới để cộng vào tổng 376. Coverage integration/combined chưa chạy trong lượt này; 391 integration tests phía trên đã chạy độc lập và PASS.

Frontend ban đầu không chạy được trong sandbox vì esbuild không đọc được thư mục cha; chạy lại trong môi trường thực thi được cấp quyền đã PASS, cả trước và sau sửa. Đây không phải lỗi source.

Integration dùng `C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqld.exe`, data directory/cổng/credentials ngẫu nhiên do isolated runner tạo. Runner không đọc `.env`, không kết nối MySQL service đang cài; đã dừng instance tạm và xóa đúng data directory sau kiểm thử. PASS này chỉ áp dụng cho instance tạm.

Build thường không có `VITE_API_BASE_URL` đã bị guard hiện hữu từ chối. Kiểm tra production build sau đó dùng PowerShell:

```powershell
cd client
$env:VITE_API_BASE_URL = 'https://api.example.com/api'
npm.cmd run build
Remove-Item Env:VITE_API_BASE_URL
```

URL này chỉ phục vụ kiểm tra biên dịch, không phải địa chỉ triển khai. Chưa kiểm tra kết nối API/hosting qua URL đó. Vite vẫn cảnh báo bundle lớn hơn 500 kB; không refactor/code split vì ngoài phạm vi deadline.

## Audit trước và sau

Đã chạy `npm audit --json` và `npm audit --omit=dev --json` ở cả root và client trước/sau. Số liệu tính theo package bị npm audit đánh dấu, không phải số advisory riêng lẻ. Cập nhật bằng **`npm audit fix`**, không dùng `--force`.

| Phạm vi | Trước | Sau |
| --- | --- | --- |
| Backend production | 4 High, 1 Moderate | **1 High**, 0 Moderate |
| Backend toàn bộ (gồm dev) | 1 Critical, 5 High, 5 Moderate | **1 High, 4 Moderate**, 0 Critical |
| Frontend production | 2 High | **0** |
| Frontend toàn bộ (gồm dev) | 1 Critical, 2 High | **0** |

Audit backend vẫn exit 1 vì các cảnh báo còn lại; chưa thể báo audit backend PASS. Bước `audit:production` hiện hữu trong CI cũng sẽ tiếp tục thất bại cho đến khi xử lý được tar một cách đã kiểm chứng. Không thêm `continue-on-error`, tắt audit hay đổi ngưỡng để che kết quả.

| Dependency | Trước | Sau |
| --- | --- | --- |
| engine.io | 6.6.11 | 6.6.13 |
| engine.io-client (root và client) | 6.6.7 | 6.6.9 |
| socket.io-adapter | 2.5.8 | 2.5.9 |
| ws (root và client) | 8.21.3 | 8.23.4 |
| semver | 7.8.5 | 7.8.6 |
| tar | 7.5.22 | 7.5.24 |
| cross-spawn (dev, root) | 7.0.6 | 7.1.2 |
| Vite (dev, client) | 7.3.7 | 7.3.8 |

Giữ nguyên Transformers.js **3.8.1**, ONNX Runtime Node **1.21.0**, ONNX Runtime Web **1.22.0-dev.20250409-89f8206ba4**, sharp **0.35.5** và override sharp hiện hữu. Đã chạy smoke native và toàn bộ các bộ test ghi ở trên; chưa tải/chạy lại mô hình CLIP thật.

### Cảnh báo chưa xử lý an toàn

- **tar 7.5.24 — 1 High production:** `onnxruntime-node@1.21.0` khai báo `tar: ^7.0.1`. Audit hiện yêu cầu tar >=8.0.2 để thoát toàn bộ cảnh báo; bản đó ngoài dải tương thích mà ONNX đang khai báo. Không ép override major hoặc nâng Transformers/ONNX sát deadline khi chưa kiểm chứng installer và inference trên các nền tảng. Tar được dùng trong installer tải/đọc archive CUDA; ứng dụng chạy CPU và `.npmrc` đã có cấu hình skip CUDA. Điều này không làm cảnh báo biến mất hoặc chứng minh package an toàn tuyệt đối. Tham chiếu một advisory còn áp dụng: [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp).
- **c8 → test-exclude → glob/minimatch — 4 Moderate dev:** c8 được pin 12.0.0 phục vụ hợp đồng coverage. Sau cập nhật tương thích, glob 13.0.7/minimatch 10.2.6 vẫn bị đánh dấu. Npm đề xuất đổi major c8 xuống 9.1.0 qua force. Không áp dụng vì có thể đổi provider/report và cần kiểm chứng coverage riêng; không tắt audit, đổi scope coverage hoặc hạ tiêu chí integrity. Advisory: [minimatch](https://github.com/advisories/GHSA-g3hv-75wg-m249), [glob](https://github.com/advisories/GHSA-qxr8-q827-836c).
- Npm hiện cảnh báo cấu hình `onnxruntime-node-install-cuda` là project config chưa được npm công nhận và có package install scripts chưa được phê duyệt theo chính sách npm trên máy. Giữ cấu hình CPU có sẵn; không tự đổi chính sách chạy script toàn cục.

## Coverage và source ZIP

ZIP không có `.git` là đặc tính bình thường. Không có metadata thật thì không thể xác nhận Git SHA đúng. `sha()` nay trả lỗi có hướng dẫn, chặn sử dụng HEAD của repository cha, xác minh HEAD là commit thật và collect/merge dừng trước khi tạo artifacts. Vẫn giữ source hash, danh sách input/test, checksum raw/report, tổng TAP không skip, kiểm tra bootstrap subprocess và tái sinh report bằng c8 như trước.

**Hai integrity tests cần Git metadata thật vẫn yêu cầu Git clone.** Trong ZIP thuần, không được diễn giải `npm test` là PASS toàn bộ; hai test đó sẽ báo lỗi prerequisite. Đây không phải chế độ fallback để bỏ test. Cách chạy đầy đủ:

1. Clone repository gốc trong thư mục mới bằng `git clone https://github.com/ninitu123456/Web_Application.git FindIt-check`.
2. Chép source từ thư mục `FindIt/` trong ZIP đè vào checkout đó, giữ nguyên `.git` thật của clone. Không lấy `.env` hoặc `node_modules` từ nơi khác. HEAD thật và hash toàn bộ input hiện tại cùng được ghi trong manifest; working tree chưa commit vẫn được nhận diện bằng sourceHash.
3. Chạy `npm ci`, `npm test`; trong `client/` chạy `npm ci`, `npm test`, typecheck/format/build như hướng dẫn.
4. Muốn coverage integration: cấu hình binary MySQL tạm theo `database/README.md`, chạy các lệnh coverage tại checkout Git. Không `git init` để thay lịch sử, không tự điền SHA, không sửa checksum và không skip tests để nhận PASS.

## Database từ source

`npm run db:inventory` chỉ đọc file, không import DB client hoặc `.env`. Lệnh đối chiếu tên bảng/cột của manifests, SQL export và toàn bộ migrations. Kiểm tra kiểu dữ liệu/constraint/SQL đầy đủ còn được thực hiện bởi database unit và integration tests.

| Nhóm | Số bảng | Số cột |
| --- | ---: | ---: |
| R1 | 5 | 38 |
| R2 | 10 | 62 |
| R3 | 12 | 92 |
| R4 | 5 | 45 |
| Tổng nghiệp vụ | **32** | **237** |

`reports`, `activity_logs` thuộc R1; `categories`, `locations` thuộc R2. Không tính `_schema_migrations`. Bảng phân công chi tiết tại `database/README.md`. Không thay đổi bất kỳ byte nào trong schema, SQL export, migrations hoặc seeds.

## Danh sách file đã sửa/tạo

Đường dẫn tương đối với `Web_Application_New/`:

1. `.gitignore` — bổ sung build/cache/log/venv/test artifacts và ZIP.
2. `README.md` — bốn thành viên, hướng dẫn ZIP/coverage, kiểm tra và đóng gói.
3. `client/.env.example` — địa chỉ support công khai; nhắc VITE không chứa secret.
4. `client/package-lock.json` — dependency frontend đã vá trong dải hiện có.
5. `client/src/pages/StaticPages.tsx` — địa chỉ support mặc định của nhóm hiện tại.
6. `database/README.md` — bảng R1–R4 và cách đếm 237 cột.
7. `database/scripts/check-inventory.js` — mới, đối chiếu database chỉ bằng đọc source/SQL.
8. `package.json` — thêm `db:inventory`.
9. `package-lock.json` — dependency backend/dev đã vá trong dải hiện có.
10. `scripts/coverage-support.js` — thông báo prerequisite Git và fail sớm; giữ nguyên integrity contract.
11. `scripts/package-source.ps1` — mới, tạo và kiểm tra ZIP source sạch.
12. `server/tests/coverage-integrity.test.js` — thêm test thiếu metadata Git.
13. `docs/SUBMISSION-REPORT.md` — báo cáo này.
14. `presentation/final-defense/ARCHIVE-NOT-SUBMISSION.md` — mới, đánh dấu tài liệu thuyết trình cũ là lịch sử, ngoài ZIP source.

Các file untracked research/thuyết trình đã tồn tại được giữ nguyên. Không coi các file đó là thay đổi do lượt này tạo ra. `Web_Application` không bị sửa source; các log kiểm tra nằm ngoài hai thư mục source và không nằm trong ZIP.

## ZIP nộp source

Tạo từ working tree hiện tại (bao gồm sửa đổi chưa commit), dựa trên các file được Git quản lý và danh sách file bàn giao mới tường minh. Giữ source, README, hai lockfiles, `.env.example`, `.npmrc` CPU, cấu hình CI, SQL schema, 38 migrations và seed data. Không đưa Git history, `.env` thật, node_modules, dist, coverage, cache, logs, venv, ZIP lồng nhau, research/thuyết trình untracked vào bản nộp.

Loại toàn bộ `presentation/` khỏi ZIP source, kể cả 813 ảnh/evidence đã được Git quản lý từ trước (khoảng 80 MB); vẫn giữ nguyên chúng trong repository. Chúng không phải tài nguyên runtime của ứng dụng. Không đóng gói lại tài liệu thuyết trình môn cũ như tài liệu của nhóm hiện tại.

Đã giải nén thử source vào thư mục riêng, chạy `npm ci` ở root và client đều exit 0. Trên dependency cài mới: auth 7/7, database unit 9/9, frontend 154/154 và production build với URL mẫu đều PASS; native Transformers/ONNX/sharp smoke và `db:inventory` PASS. Bản giải nén không có `.git`: đã xác nhận `sha`, collect và merge từ chối rõ prerequisite; không báo coverage Git-dependent PASS trong ZIP. Thay đổi sau lần giải nén chỉ là báo cáo và bộ lọc screenshot của script đóng gói, không thay source runtime hoặc lockfiles.

Script rà credential theo mẫu có độ tin cậy cao, từ chối private key/API token dạng thật; các password giả, hash hoặc token fixture dùng cho unit tests vẫn là source kiểm thử. Ví dụ `.env` chỉ chứa chỗ trống cho các khóa bí mật. Kiểm tra tự động không thay thế việc xác nhận các khóa đã từng xuất hiện trong Git history; history không được đóng gói hoặc viết lại.

Chạy `powershell -ExecutionPolicy Bypass -File scripts/package-source.ps1` tại gốc. Mặc định tạo `../FindIt-source.zip`, không ghi đè ZIP đã có. Script kiểm tra từng đường dẫn, từ chối symlink/reparse point, mở lại và đọc toàn bộ entry sau nén, rồi in SHA-256 để đối chiếu. Bản ZIP không phải một checkout Git; dùng hướng dẫn coverage ở trên khi cần kiểm chứng đầy đủ.
