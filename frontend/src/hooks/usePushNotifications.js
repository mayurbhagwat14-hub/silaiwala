import { useState, useEffect } from 'react';
import { messaging, getToken, onMessage } from '../config/firebase';
import api from '../utils/api';
import { playNotificationSound } from '../utils/audio';
import toast from 'react-hot-toast';

let _currentDeviceToken = localStorage.getItem('fcm_token') || null;

/**
 * Get the current device's FCM token.
 */
export const getCurrentDeviceFcmToken = () => _currentDeviceToken;

/**
 * Register FCM token with backend API (EXACTLY ONCE per token).
 */
const syncTokenWithBackend = async (token, userId = null) => {
  if (!token) return;

  // ONLY sync FCM token if an active user authentication token exists
  const hasAuthToken = !!(
    localStorage.getItem('token') ||
    localStorage.getItem('jwt_token') ||
    localStorage.getItem('customer_token') ||
    localStorage.getItem('tailor_token') ||
    localStorage.getItem('delivery_token') ||
    localStorage.getItem('exec_token') ||
    localStorage.getItem('executive_token')
  );

  if (!hasAuthToken) {
    return; // User is logged out / on login-signup pages. Skip backend API call.
  }

  _currentDeviceToken = token;
  localStorage.setItem('fcm_token', token);

  const userSuffix = userId ? String(userId).slice(-8) : 'gen';
  const syncedKey = `fcm_token_synced_${userSuffix}_${token.slice(-10)}`;
  const syncStatus = localStorage.getItem(syncedKey);
  if (syncStatus === 'true') {
    return; // Token already registered for this login session. Prevent repeated API calls.
  }

  const payload = {
    fcmToken: token,
    token: token,
    platform: 'web'
  };

  try {
    await api.put('/user/fcm-token', payload);
    localStorage.setItem(syncedKey, 'true');
    console.log('[FCM] Token registered via PUT /user/fcm-token for user:', userId || 'current');
  } catch (err) {
    try {
      await api.post('/notifications/fcm-token', payload);
      localStorage.setItem(syncedKey, 'true');
      console.log('[FCM] Token registered via POST /notifications/fcm-token fallback for user:', userId || 'current');
    } catch (fallbackErr) {
      console.warn('[FCM] Token registration warning:', fallbackErr.message);
    }
  }
};

/**
 * Send a test push notification to the current user's devices.
 * 
 * This function simply calls the backend API.
 * Backend uses stored tokens from MongoDB (fcmToken for web, fcmTokenMobile for mobile)
 * and sends notification via Firebase Admin SDK.
 * 
 * No Notification.requestPermission() or Firebase client SDK calls here
 * because Flutter WebView hangs on those calls.
 */
export const testPushToThisDevice = async () => {
  console.log('[TEST-PUSH] Sending test-push request to backend...');
  
  const response = await api.post('/notifications/test-push', {});
  
  if (response.data && response.data.success === false) {
    throw new Error(response.data.message || 'Push notification failed to deliver.');
  }
  
  return response.data;
};

/**
 * Remove this device's FCM token from DB on logout.
 */
export const removeDeviceTokenOnLogout = async () => {
  const deviceToken = getCurrentDeviceFcmToken() || localStorage.getItem('fcm_token');
  if (deviceToken) {
    try {
      await api.post('/notifications/fcm-token/remove', { fcmToken: deviceToken, token: deviceToken }).catch(async () => {
        await api.post('/auth/logout', { fcmToken: deviceToken, token: deviceToken });
      });
      console.log('[FCM] Device token removed from DB on logout');
    } catch (err) {
      console.error('[FCM] Failed to remove token on logout:', err.message);
    }
    
    // Clear all synced keys in localStorage so new user login re-registers token cleanly
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('fcm_token_synced_')) {
          localStorage.removeItem(key);
        }
      });
    } catch (_) {}
  }
  _currentDeviceToken = null;
  localStorage.removeItem('fcm_token');
};

export const usePushNotifications = (user) => {
  const [fcmToken, setFcmToken] = useState(_currentDeviceToken);
  const userId = user?._id || user?.id || user?.user?._id || user?.data?._id || null;

    // ── 1. FLUTTER WEBVIEW NATIVE FCM TOKEN BRIDGE (ALWAYS ACTIVE) ──
  useEffect(() => {
    const handleMobileToken = async (nativeToken) => {
      window.isFlutterApp = true;
      if (!nativeToken) return;
      console.log('[FCM-Bridge] Received native mobile FCM token from Flutter WebView:', nativeToken.substring(0, 15) + '...');
      _currentDeviceToken = nativeToken;
      localStorage.setItem('fcm_token', nativeToken);
      
      // If we are already logged in, sync it immediately
      const currentUserId = typeof user === 'object' ? (user?._id || user?.id || user?.user?._id || user?.data?._id || null) : null;
      if (currentUserId) {
        try {
          await api.put('/user/fcm-token', {
            fcmToken: nativeToken,
            token: nativeToken,
            platform: 'mobile'
          });
          console.log('[FCM-Bridge] Successfully registered native Flutter FCM token in backend!');
        } catch (err) {
          console.warn('[FCM-Bridge] Failed to register native Flutter FCM token:', err.message);
        }
      }
    };

    window.receiveMobileFcmToken = handleMobileToken;
    window.setMobileFcmToken = handleMobileToken;

    const handlePostMessage = (event) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && (data.type === 'FCM_TOKEN' || data.type === 'SET_FCM_TOKEN') && data.token) {
          handleMobileToken(data.token);
        }
      } catch (_) {}
    };

    window.addEventListener('message', handlePostMessage);
    
    return () => {
      window.removeEventListener('message', handlePostMessage);
      delete window.receiveMobileFcmToken;
      delete window.setMobileFcmToken;
    };
  }, [user]);

  // ── 2. WEB PUSH PERMISSION & FOREGROUND NOTIFICATIONS (ONLY WHEN LOGGED IN) ──
  useEffect(() => {
    if (!userId) return; // Skip FCM push token request for logged-out visitors & login/signup pages

    const requestPermissionAndGetToken = async () => {
      try {
        if (!('Notification' in window)) {
          console.warn('[FCM] Notifications are not supported in this browser.');
          // Still try to sync any native token from Flutter
          const savedToken = localStorage.getItem('fcm_token');
          if (savedToken) {
            await syncTokenWithBackend(savedToken, userId);
            try {
              await api.put('/user/fcm-token', { fcmToken: savedToken, token: savedToken, platform: 'mobile' });
              console.log('[FCM] Synced native mobile token to backend (no Notification API)');
            } catch (e) {}
          }
          return;
        }

        // Use timeout-based detection instead of unreliable regex
        // If requestPermission() hangs for 2 seconds → we're in a WebView
        let permission = 'default';
        try {
          permission = await Promise.race([
            Notification.requestPermission(),
            new Promise(resolve => setTimeout(() => resolve('timeout'), 2000))
          ]);
        } catch (e) {
          console.warn('[FCM] Permission request error:', e);
        }

        if (permission === 'timeout') {
          // We're in a Flutter WebView — sync native token if available
          console.log('[FCM] Permission request timed out (WebView detected). Syncing native token...');
          const savedNativeToken = localStorage.getItem('fcm_token');
          if (savedNativeToken) {
            _currentDeviceToken = savedNativeToken;
            await syncTokenWithBackend(savedNativeToken, userId);
            try {
              await api.put('/user/fcm-token', { fcmToken: savedNativeToken, token: savedNativeToken, platform: 'mobile' });
              console.log('[FCM] Native mobile token synced to backend successfully!');
            } catch (e) {}
          }
          return;
        }

        if (permission === 'granted') {
          const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;

          let registration;
          if ('serviceWorker' in navigator) {
            await navigator.serviceWorker.register('/sw.js', { scope: '/' });
            registration = await navigator.serviceWorker.ready;
          }

          const currentToken = await getToken(messaging, {
            vapidKey,
            serviceWorkerRegistration: registration
          });

          if (currentToken) {
            setFcmToken(currentToken);
            await syncTokenWithBackend(currentToken, userId);
          }
        }
      } catch (err) {
        console.error('[FCM] Error obtaining push token:', err);
      }
    };

    requestPermissionAndGetToken();

    const unsubscribe = onMessage(messaging, async (payload) => {
      console.log('[FCM] Foreground data message received:', payload);

      window.dispatchEvent(new CustomEvent('fcm_message', { detail: payload }));

      try { playNotificationSound(user?.role || 'customer'); } catch (e) { console.error(e); }

      const title = payload?.data?.title || payload?.notification?.title || 'SewZella';
      const body = payload?.data?.body || payload?.data?.message || payload?.notification?.body || 'New Notification';

      const orderId = payload?.data?.orderId || payload?.data?.id || payload?.data?.order;
      const status = payload?.data?.status;

      let toastId;
      if (orderId && status) {
        toastId = `toast-status-${orderId}-${String(status).toLowerCase()}`;
      } else if (orderId) {
        toastId = `toast-new-order-${orderId}`;
      } else {
        toastId = `toast-fcm-${title}-${body}`.replace(/\s+/g, '-').toLowerCase();
      }

      toast.success(`🔔 ${title}\n${body}`, {
        id: toastId,
        position: 'top-right',
        duration: 5000,
        style: {
          borderRadius: '16px',
          background: '#111827',
          color: '#fff',
          fontWeight: 'bold',
          fontSize: '14px',
          padding: '14px 22px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
        }
      });

      // Show OS-level native notification in foreground
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          const iconUrl = window.location.origin + '/logo.png';
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            const registration = await navigator.serviceWorker.ready;
            registration.showNotification(title, {
              body,
              icon: iconUrl,
              badge: iconUrl,
              data: payload.data,
              vibrate: [200, 100, 200],
              tag: 'fcm-foreground-' + Date.now()
            });
          } else {
            new Notification(title, { body, icon: iconUrl });
          }
        } catch (_err) {
          console.warn('[FCM] Foreground OS notification error:', _err);
          try { new Notification(title, { body }); } catch (fallbackErr) { console.warn(fallbackErr); }
        }
      }
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [userId]);

  return { fcmToken };
};
