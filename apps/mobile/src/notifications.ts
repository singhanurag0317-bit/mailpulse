import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { registerPushToken } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Registers the Android device's native FCM token (100% free tier) with MailPulse backend.
 */
export async function setupAndroidPushNotifications(): Promise<boolean> {
  if (!Device.isDevice || Platform.OS !== 'android') return false;

  await Notifications.setNotificationChannelAsync('priority', {
    name: 'Important Emails (P1/P2)',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#22d3ee',
  });

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return false;

  try {
    const deviceToken = await Notifications.getDevicePushTokenAsync();
    if (typeof deviceToken.data === 'string' && deviceToken.data.length > 10) {
      return await registerPushToken(deviceToken.data);
    }
  } catch {
    // FCM google-services.json required for production APK push delivery
  }
  return false;
}
