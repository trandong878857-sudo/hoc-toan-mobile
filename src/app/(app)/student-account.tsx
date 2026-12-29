import { StudentAccountScreen } from '../../components/StudentAccountScreen';

// Route Stack độc nhất cho màn Hồ sơ & Cài đặt học sinh (A1):
// không trùng bất kỳ tên tab nào trong (tabs) để router.push('/(app)/student-account')
// luôn mở đúng Hồ sơ ngay cả khi showToday = false.
export default function StudentAccountRoute() {
  return <StudentAccountScreen />;
}
