import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

function decodeKey(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function compatible(sub: PushSubscription, key: Uint8Array) {
  const registered = sub.options?.applicationServerKey;
  if (!registered) return true;
  const bytes = new Uint8Array(registered);
  return bytes.length === key.length && key.every((byte, i) => bytes[i] === byte);
}

function unavailable() {
  if (!window.isSecureContext)
    return 'Wicket alerts require HTTPS or localhost. Open the secure site on your phone.';
  if (!('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window)) {
    return 'This browser cannot receive push alerts. On iPhone, add the site to your Home Screen and open it there.';
  }
  return null;
}

async function getManager() {
  let timer: number | undefined;
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('Worker unavailable')), 8000);
      }),
    ]);
    return registration.pushManager;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function readAlertMatch() {
  if (unavailable() || Notification.permission !== 'granted') return null;
  const sub = await (await getManager()).getSubscription();
  const auth = sub?.toJSON().keys?.auth;
  if (!sub || !auth) return null;
  const [{ publicKey }, status] = await Promise.all([
    api.pushVapidKey(),
    api.pushStatus(sub.endpoint, auth),
  ]);
  return compatible(sub, decodeKey(publicKey)) ? status.matchId : null;
}

export async function changeAlerts(matchId: string, token: string | null, disable: boolean) {
  const unsupported = unavailable();
  if (unsupported) return unsupported;
  // Ask within the button gesture. Waiting for the service worker first loses activation on mobile.
  if (!disable) {
    const permission =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    if (permission === 'denied')
      return 'Notifications are blocked. Allow notifications in site settings, then try again.';
    if (permission !== 'granted') return 'Permission dismissed. Tap the bell to try again.';
  }
  const manager = await getManager();
  let sub = await manager.getSubscription();
  if (disable) {
    if (sub) {
      await api.pushUnsubscribe(sub.endpoint);
      await sub.unsubscribe();
    }
    return null;
  }
  const key = decodeKey((await api.pushVapidKey()).publicKey);
  if (sub && !compatible(sub, key)) {
    await api.pushUnsubscribe(sub.endpoint);
    await sub.unsubscribe();
    sub = null;
  }
  const active = sub ?? (await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  try {
    // A browser endpoint follows one match. Rebind it on a match switch.
    await api.pushSubscribe(matchId, active.toJSON(), token);
  } catch (error) {
    if (!sub) await active.unsubscribe().catch(() => false);
    throw error;
  }
  return null;
}

export function useWicketAlerts(matchId: string, title: string, token: string | null) {
  const [followed, setFollowed] = useState<string | null>(null);
  const [pushBusy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const changing = useRef(false);
  const pushEnabled = followed === matchId;

  useEffect(() => {
    const refresh = () => {
      if (changing.current) return;
      const current = ++revision.current;
      void readAlertMatch()
        .then((id) => {
          if (current === revision.current) setFollowed(id);
        })
        .catch(() => {
          if (current === revision.current) setFollowed(null);
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      ++revision.current;
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function handleTogglePush() {
    if (changing.current) return;
    changing.current = true;
    ++revision.current;
    setBusy(true);
    setNotice('');
    try {
      const issue = await changeAlerts(matchId, token, pushEnabled);
      if (issue) {
        setNotice(issue);
        return;
      }
      setFollowed(pushEnabled ? null : matchId);
      setNotice(pushEnabled ? 'Wicket alerts turned off.' : 'Wicket alerts on for ' + title + '.');
    } catch (error) {
      setNotice(
        error instanceof DOMException &&
          ['AbortError', 'NotAllowedError', 'NotSupportedError'].includes(error.name)
          ? 'Push registration failed. Check browser push services and notification permissions, then retry.'
          : 'Could not update alerts. Check your connection and try again.',
      );
      setFollowed(await readAlertMatch().catch(() => null));
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return { pushEnabled, pushBusy, handleTogglePush, notice, dismissNotice: () => setNotice('') };
}
