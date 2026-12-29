import ProfileScreen from './(tabs)/profile';

// Stack route cho màn Hồ sơ & Cài đặt (mở từ nút Avatar trên mọi tab, hoạt động kể cả khi showToday = false).
export default function ProfileStackRoute() {
  return <ProfileScreen isStack />;
}
