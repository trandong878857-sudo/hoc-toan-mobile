import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import * as ScreenOrientation from 'expo-screen-orientation'; import { Platform } from 'react-native';
export async function enterVideoFullscreenOrientation(): Promise<void> { if (Platform.OS === 'web') return; try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export async function exitVideoFullscreenOrientation(): Promise<void> { if (Platform.OS === 'web') return; try {
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
