import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/** Rung phản hồi khi quét QR / xác nhận (native: Capacitor Haptics; web: navigator.vibrate) */
export async function hapticTap(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(60);
    }
  } catch {
    /* bỏ qua */
  }
}

export async function hapticSuccess(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.notification({ type: 'SUCCESS' as never }).catch(async () => {
        await Haptics.impact({ style: ImpactStyle.Light });
      });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([50, 40, 80]);
    }
  } catch {
    /* bỏ qua */
  }
}
