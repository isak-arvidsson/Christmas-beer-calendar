import { useState, useEffect, useCallback } from 'react';
import { TesterId } from '../types.ts';
import {
  deletePushSubscriptionFromFirestore,
  getCurrentUserIdToken,
  savePushSubscriptionToFirestore,
} from '../firebase.ts';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectIsIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function extractSubscriptionKeys(
  subscription: PushSubscription
): { endpoint: string; p256dh: string; auth: string } | null {
  const json = subscription.toJSON();
  const endpoint = json.endpoint || subscription.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    return null;
  }
  return { endpoint, p256dh, auth };
}

export interface UsePushNotificationsResult {
  isSupported: boolean;
  isVapidConfigured: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  needsIOSInstall: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  isBusy: boolean;
  error: string | null;
  statusMessage: string | null;
  clearMessages: () => void;
  subscribe: () => Promise<boolean>;
  unsubscribe: () => Promise<void>;
  sendTestNotification: (day: number) => Promise<void>;
}

export function usePushNotifications(
  uid: string | null,
  testerId: TesterId
): UsePushNotificationsResult {
  const [isIOS] = useState<boolean>(detectIsIOS);
  const [isStandalone, setIsStandalone] = useState<boolean>(detectIsStandalone);
  const [isSupported] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
  );
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  );
  const [isSubscribed, setIsSubscribed] = useState<boolean>(false);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const isVapidConfigured = VAPID_PUBLIC_KEY.length > 0;
  const needsIOSInstall = isIOS && !isStandalone;

  // Keep standalone state synced if display-mode changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleChange = () => setIsStandalone(detectIsStandalone());
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);

  // Inspect existing subscription and keep Firestore synced for the current signed-in user
  useEffect(() => {
    if (!isSupported) return;
    setPermission(Notification.permission);

    if (!uid) {
      setIsSubscribed(false);
      return;
    }

    let isCancelled = false;

    const syncSubscription = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || isCancelled) {
          if (!isCancelled) setIsSubscribed(false);
          return;
        }
        const existing = await reg.pushManager.getSubscription();
        if (isCancelled) return;

        if (existing) {
          setIsSubscribed(true);
          const keys = extractSubscriptionKeys(existing);
          if (keys) {
            await savePushSubscriptionToFirestore(uid, testerId, keys).catch((syncErr) => {
              console.warn('Could not sync existing push subscription:', syncErr);
            });
          }
        } else {
          setIsSubscribed(false);
        }
      } catch (err) {
        console.warn('Could not check push subscription status:', err);
      }
    };

    void syncSubscription();

    return () => {
      isCancelled = true;
    };
  }, [isSupported, uid, testerId]);

  const clearMessages = useCallback(() => {
    setError(null);
    setStatusMessage(null);
  }, []);

  const subscribe = useCallback(async (): Promise<boolean> => {
    if (!uid) return false;
    setError(null);
    setStatusMessage(null);

    if (needsIOSInstall) {
      setError('Installera appen på hemskärmen först för att aktivera pushnotiser på iOS.');
      return false;
    }
    if (!isSupported) {
      setError('Den här webbläsaren stödjer inte pushnotiser.');
      return false;
    }
    if (!isVapidConfigured) {
      setError('Pushnotiser är inte konfigurerade ännu (VAPID-nyckel saknas i miljövariablerna).');
      return false;
    }

    setIsBusy(true);
    try {
      const nextPermission = await Notification.requestPermission();
      setPermission(nextPermission);

      if (nextPermission !== 'granted') {
        setError(
          nextPermission === 'denied'
            ? 'Notiser är blockerade i webbläsaren. Tillåt notiser i enhetens eller webbläsarens inställningar.'
            : 'Tillåtelse för notiser gavs inte.'
        );
        return false;
      }

      const registration =
        (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.ready);

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
      }

      const keys = extractSubscriptionKeys(subscription);
      if (!keys) {
        throw new Error('Kunde inte läsa krypteringsnycklar från webbläsaren.');
      }

      await savePushSubscriptionToFirestore(uid, testerId, keys);
      setIsSubscribed(true);
      setStatusMessage('Pushnotiser är nu aktiverade på den här enheten!');
      return true;
    } catch (err) {
      console.error('Failed to subscribe to push notifications:', err);
      setError('Kunde inte aktivera pushnotiser just nu. Försök igen.');
      return false;
    } finally {
      setIsBusy(false);
    }
  }, [uid, testerId, needsIOSInstall, isSupported, isVapidConfigured]);

  const unsubscribe = useCallback(async (): Promise<void> => {
    if (!uid || !isSupported) return;
    setError(null);
    setStatusMessage(null);
    setIsBusy(true);

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();

      if (subscription) {
        await deletePushSubscriptionFromFirestore(uid, subscription.endpoint);
        await subscription.unsubscribe();
      }

      setIsSubscribed(false);
      setStatusMessage('Pushnotiser är avstängda på den här enheten.');
    } catch (err) {
      console.error('Failed to unsubscribe from push notifications:', err);
      setError('Kunde inte stänga av pushnotiser just nu. Försök igen.');
    } finally {
      setIsBusy(false);
    }
  }, [uid, isSupported]);

  const sendTestNotification = useCallback(
    async (day: number): Promise<void> => {
      if (!uid) return;
      setError(null);
      setStatusMessage(null);
      setIsBusy(true);

      try {
        const idToken = await getCurrentUserIdToken();
        if (!idToken) {
          setError('Du måste vara inloggad för att skicka en testnotis.');
          return;
        }

        const safeDay = Math.min(24, Math.max(1, Math.round(day)));
        const response = await fetch('/api/notify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ mode: 'test', day: safeDay }),
        });

        let data: { sent?: number; totalTargets?: number; error?: string } = {};
        try {
          data = (await response.json()) as {
            sent?: number;
            totalTargets?: number;
            error?: string;
          };
        } catch {
          // Non-JSON response (e.g. local Vite dev without Vercel API server)
        }

        if (!response.ok) {
          if (response.status === 404) {
            setError(
              'API-routen /api/notify är endast aktiv när appen körs på Vercel (med konfigurerade VAPID-nycklar).'
            );
          } else {
            setError(data.error || 'Kunde inte skicka testnotis just nu.');
          }
          return;
        }

        if ((data.sent ?? 0) > 0) {
          setStatusMessage('Testnotis skickad! Håll utkik bland dina notiser.');
        } else if ((data.totalTargets ?? 0) === 0) {
          setError('Ingen aktiv prenumeration hittades. Prova att stänga av och aktivera notiser igen.');
        } else {
          setError('Testnotisen kunde inte levereras. Prova att stänga av och aktivera notiser på nytt.');
        }
      } catch {
        setError('Nätverksfel vid skickande av testnotis. Kontrollera din uppkoppling.');
      } finally {
        setIsBusy(false);
      }
    },
    [uid]
  );

  return {
    isSupported,
    isVapidConfigured,
    isIOS,
    isStandalone,
    needsIOSInstall,
    permission,
    isSubscribed,
    isBusy,
    error,
    statusMessage,
    clearMessages,
    subscribe,
    unsubscribe,
    sendTestNotification,
  };
}
