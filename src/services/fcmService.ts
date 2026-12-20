import { getApp } from 'firebase/app';
import { getMessaging, getToken, onMessage, type MessagePayload } from 'firebase/messaging';
import { checkPushNotificationSupport, FIREBASE_MESSAGING_VAPID_CONFIGURED } from './firebase';

export interface FcmRegistrationResult {
  token: string | null;
  status: 'registered' | 'vapid_missing' | 'permission_denied' | 'unsupported' | 'error';
  message: string;
}

export interface ServerFcmStatus {
  configured: boolean;
  status: string;
  message: string;
}

export async function fetchServerFcmStatus(): Promise<ServerFcmStatus> {
  try {
    const res = await fetch('/api/rescuemesh/fcm-status', { cache: 'no-store' });
    if (!res.ok) {
      return {
        configured: false,
        status: 'unavailable',
        message: 'Could not verify server-side FCM status.',
      };
    }
    return (await res.json()) as ServerFcmStatus;
  } catch {
    return {
      configured: false,
      status: 'unavailable',
      message: 'Could not reach server-side FCM status endpoint.',
    };
  }
}

export async function requestFcmToken(): Promise<FcmRegistrationResult> {
  const support = await checkPushNotificationSupport();
  if (!support.supported) {
    return {
      token: null,
      status: 'unsupported',
      message: support.reason || 'Firebase Cloud Messaging is not supported on this browser.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return {
      token: null,
      status: 'permission_denied',
      message: 'Browser notification permission was denied.',
    };
  }

  if (!FIREBASE_MESSAGING_VAPID_CONFIGURED) {
    return {
      token: null,
      status: 'vapid_missing',
      message:
        'Browser notifications are allowed, but VITE_FIREBASE_VAPID_KEY is not configured. In-app real-time alerts remain active.',
    };
  }

  try {
    const messaging = getMessaging(getApp());
    const vapidKey = String(import.meta.env.VITE_FIREBASE_VAPID_KEY || '');
    const swRegistration = await navigator.serviceWorker.ready;
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: swRegistration,
    });
    if (!token) {
      return {
        token: null,
        status: 'error',
        message: 'FCM did not return a push token for this browser session.',
      };
    }
    return {
      token,
      status: 'registered',
      message: 'FCM push notifications enabled for this volunteer device.',
    };
  } catch {
    return {
      token: null,
      status: 'error',
      message: 'Unable to retrieve FCM token in this browser environment. In-app alerts remain active.',
    };
  }
}

export async function subscribeForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  const support = await checkPushNotificationSupport();
  if (!support.supported || !FIREBASE_MESSAGING_VAPID_CONFIGURED) {
    return () => {};
  }
  try {
    const messaging = getMessaging(getApp());
    return onMessage(messaging, onPayload);
  } catch {
    return () => {};
  }
}

export async function triggerServerFcmDispatch(input: {
  incidentId: string;
  lat: number;
  lng: number;
  radiusKm: number;
  isTestEvent: boolean;
  tokens?: string[];
}): Promise<{
  sent: boolean;
  fcmStatus: 'sent' | 'not_configured' | 'no_tokens' | 'failed';
  deliveredCount: number;
  message: string;
}> {
  try {
    const res = await fetch('/api/rescuemesh/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json()) as {
      sent?: boolean;
      fcmStatus?: 'sent' | 'not_configured' | 'no_tokens' | 'failed';
      deliveredCount?: number;
      message?: string;
    };
    return {
      sent: Boolean(data.sent),
      fcmStatus: data.fcmStatus || 'failed',
      deliveredCount: typeof data.deliveredCount === 'number' ? data.deliveredCount : 0,
      message: data.message || 'FCM notification dispatch checked.',
    };
  } catch {
    return {
      sent: false,
      fcmStatus: 'failed',
      deliveredCount: 0,
      message: 'Could not reach FCM dispatch endpoint. Real-time Firestore alerts remain active.',
    };
  }
}
