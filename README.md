# Học Gì Học Đi — app React Native

App di động (Expo SDK 58, Expo Router, TypeScript) cho hệ thống
hocgihocdi.online: cổng học sinh + cổng giáo viên đầy đủ như web.

## Cấu trúc

- `src/app/login.tsx`, `forgot-password.tsx` — đăng nhập học sinh
  (mật khẩu / mã OTP email).
- `src/app/teacher-login.tsx`, `teacher-register.tsx` — cổng giáo viên.
  Chủ sở hữu đăng nhập bằng email owner + mật khẩu owner (phiên cookie
  `ht-owner-session` qua `POST /owner/login`); giáo viên ngoài bằng
  mật khẩu hoặc mã OTP email (`teacherToken`).
- `src/app/(app)/` — học sinh: Tổng quan (đếm ngược thi, điểm, chỗ yếu),
  Thư viện đề, Khóa học, Kho video, Hồ sơ; chi tiết khóa/bài học (video +
  quiz), chi tiết đề, làm bài thi qua link (đếm ngược, tự lưu, giám sát
  chuyển tab, kết quả theo điểm server), onboarding, vào lớp bằng mã.
- `src/app/(teacher)/` — giáo viên: Tổng quan, Lớp học, Đề (đề đã tạo +
  thư viện + nhận đề bằng mã chia sẻ), Khóa học, Hồ sơ; chi tiết lớp/học
  sinh/khóa/đề/link thi/ngân hàng câu hỏi; màn Thêm: ngân hàng, video,
  đơn hàng, gợi ý luyện, quản trị giáo viên (chủ sở hữu), ngân hàng
  nhận tiền.
- `src/lib/api.ts` — client duy nhất gọi `POST /actions` (retry có kiểm
  soát; OTP/đăng nhập/nộp bài không tự retry), toàn bộ action học sinh +
  giáo viên, cookie chủ sở hữu.
- `src/lib/auth.tsx`, `session.ts` — phiên học sinh/giáo viên trong
  SecureStore, một vai tại một thời điểm, 401 tự đăng xuất.
- `src/components/MathContent.tsx` — MỘT WebView duy nhất cho cả vùng
  nội dung toán: KaTeX đóng gói sẵn (`src/lib/katexBundle.ts`, file sinh
  tự động từ katex/dist — không sửa tay), hình TikZ lấy PNG từ server
  `getTikzImage` (thử lại 4s/8s, cache theo mã), bảng tabular, công thức
  trần không bọc `$`. Danh sách dùng FlatList native, không WebView.
- `src/components/VideoPlayer.tsx` — expo-video cho MP4/WebM (URL ký hết
  hạn 3600s, xin URL mới 1 lần khi lỗi), WebView nhúng YouTube/Vimeo.

## Quy tắc quan trọng

- App native KHÔNG hiện giá/mua/QR cho học sinh (Apple 3.1.1) — chỉ ô
  nhập mã kích hoạt, chữ trung tính.
- Điểm: dashboard/thi là hundredths (chia 100); `bestScore` thư viện đã
  thang 10; quiz là số câu đúng/tổng. Không tự tính lại điểm.
- Token/mật khẩu/OTP không bao giờ ghi log.
- `android/` và `ios/` là thư mục sinh tự động (CNG) — không sửa tay,
  cấu hình qua `app.json`/plugin. Cài thư viện bằng `npx expo install`.

## Kiểm chứng

```bash
npx tsc --noEmit
npx expo lint
npx expo export --platform android
```

Build APK release local: xem mục "Build notes" trong `AGENTS.md`
(proxy Gradle, CA egress xoay vòng, repo Maven local cho react-android).
