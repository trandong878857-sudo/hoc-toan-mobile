// Điều khiển hướng màn hình khi vào / thoát chế độ Toàn màn hình của video
// (Đợt 5.2+ C2 Mobile): mở xoay ngang LANDSCAPE khi vào Fullscreen và trả về
// PORTRAIT_UP khi thoát; bọc phòng thủ để không bao giờ crash trên Web hoặc máy
// chặn khóa xoay.
import * as ScreenOrientation from 'expo-screen-orientation';
import { Platform } from 'react-native';

export async function enterVideoFullscreenOrientation(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
  } catch {
    // Fallback an toàn nếu máy khóa xoay ở cấp hệ thống
  }
}

export async function exitVideoFullscreenOrientation(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    // Fallback an toàn nếu thiết bị không hỗ trợ khóa PORTRAIT_UP
  }
}
