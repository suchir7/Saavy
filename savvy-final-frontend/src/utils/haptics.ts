import * as ExpoHaptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

type ImpactStyle = Parameters<typeof ExpoHaptics.impactAsync>[0];
type NotificationType = Parameters<typeof ExpoHaptics.notificationAsync>[0];

let hapticsDisabled = false;

function runVibrationFallback(pattern: number | number[]): void {
  if (Platform.OS !== 'android') return;
  try {
    Vibration.vibrate(pattern);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Haptics] Android vibration fallback failed: ${message}`);
  }
}

function runHaptic(effect: () => Promise<void>, fallbackPattern: number | number[]): void {
  if (hapticsDisabled) {
    runVibrationFallback(fallbackPattern);
    return;
  }

  void Promise.resolve()
    .then(effect)
    .catch((error: unknown) => {
      hapticsDisabled = true;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[Haptics] Native feedback unavailable; using vibration fallback where supported: ${message}`);
      runVibrationFallback(fallbackPattern);
    });
}

export const ImpactFeedbackStyle = ExpoHaptics.ImpactFeedbackStyle;
export const NotificationFeedbackType = ExpoHaptics.NotificationFeedbackType;

export function impactAsync(style: ImpactStyle): void {
  const duration = style === ExpoHaptics.ImpactFeedbackStyle.Heavy ? 35
    : style === ExpoHaptics.ImpactFeedbackStyle.Medium ? 20
    : 10;
  runHaptic(() => ExpoHaptics.impactAsync(style), duration);
}

export function notificationAsync(type: NotificationType): void {
  const pattern = type === ExpoHaptics.NotificationFeedbackType.Error ? [0, 20, 40, 20] : [0, 30];
  runHaptic(() => ExpoHaptics.notificationAsync(type), pattern);
}

export function selectionAsync(): void {
  runHaptic(() => ExpoHaptics.selectionAsync(), 8);
}
