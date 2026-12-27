import type { BallEvent } from '@krikbuzz/shared';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const LOCAL_ALERT_KEY = 'krikbuzz_local_wicket_match_v1';

function readLocalAlertMatch(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(LOCAL_ALERT_KEY);
  } catch {
    return null;
  }
}

function writeLocalAlertMatch(matchId: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (matchId) localStorage.setItem(LOCAL_ALERT_KEY, matchId);
    else localStorage.removeItem(LOCAL_ALERT_KEY);
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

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
  if (!sub || !auth) return readLocalAlertMatch();
  const [{ publicKey }, status] = await Promise.all([
    api.pushVapidKey(),
    api.pushStatus(sub.endpoint, auth),
  ]);
  return compatible(sub, decodeKey(publicKey)) ? status.matchId : readLocalAlertMatch();
}

export async function showLocalWicketNotification(ball: BallEvent): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const active = ball.scoreboard.activeSummary;
  const title = `WICKET! ${ball.dismissedBatterName ?? ball.batsmanName} OUT`;
  const options: NotificationOptions & { renotify?: boolean } = {
    body: `${ball.dismissalText ?? 'Wicket!'} • ${active.battingTeamShort} ${active.runs}/${active.wickets} (${active.overs} ov)`,
    icon: '/brand/icon-192.png',
    badge: '/favicon.svg',
    tag: `krikbuzz-wicket-${ball.matchId}-${ball.cycle}-${ball.seq}`,
    renotify: true,
    data: { matchId: ball.matchId },
  };

  try {
    const registration = await navigator.serviceWorker?.ready;
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
      return;
    }
  } catch {
    // Fall back to direct window Notification
  }

  try {
    new Notification(title, options);
  } catch {
    // Ignore if blocked by OS/browser focus rules
  }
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
    writeLocalAlertMatch(null);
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
    writeLocalAlertMatch(null);
  } catch (error) {
    if (!sub) await active.unsubscribe().catch(() => false);
    throw error;
  }
  return null;
}

export function useWicketAlerts(
  matchId: string,
  title: string,
  token: string | null,
  latestBall?: BallEvent | null,
) {
  const [followed, setFollowed] = useState<string | null>(null);
  const [localFallback, setLocalFallback] = useState<boolean>(() => Boolean(readLocalAlertMatch()));
  const [pushBusy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const changing = useRef(false);
  const notifiedBallKey = useRef<string>('');
  const pushEnabled = followed === matchId;

  useEffect(() => {
    const refresh = () => {
      if (changing.current) return;
      const current = ++revision.current;
      void readAlertMatch()
        .then((id) => {
          if (current === revision.current) {
            setFollowed(id);
            setLocalFallback(Boolean(id && readLocalAlertMatch() === id));
          }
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
    if (!localFallback || followed !== matchId || !latestBall?.isWicket) return;
    if (latestBall.matchId !== matchId) return;
    const key = `${latestBall.matchId}:${latestBall.cycle}:${latestBall.seq}`;
    if (notifiedBallKey.current === key) return;
    notifiedBallKey.current = key;
    void showLocalWicketNotification(latestBall);
  }, [localFallback, followed, matchId, latestBall]);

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
      setLocalFallback(false);
      setFollowed(pushEnabled ? null : matchId);
      setNotice(pushEnabled ? 'Wicket alerts turned off.' : 'Wicket alerts on for ' + title + '.');
    } catch (error) {
      const isPushServiceError =
        error instanceof DOMException &&
        (error.name === 'AbortError' || error.name === 'NotSupportedError');
      if (
        !pushEnabled &&
        isPushServiceError &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        writeLocalAlertMatch(matchId);
        setLocalFallback(true);
        setFollowed(matchId);
        setNotice(
          'Background push service is unavailable in this browser (e.g. Brave requires "Use Google services for push messaging"). Live wicket alerts are ON for ' +
            title +
            ' while this tab is open.',
        );
      } else if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setNotice(
          'Notifications are blocked by browser or system settings. Allow notifications for this site and retry.',
        );
        setFollowed(await readAlertMatch().catch(() => null));
      } else if (isPushServiceError) {
        setNotice(
          'Push registration failed (' +
            error.name +
            '). Check browser push services (in Brave, enable "Use Google services for push messaging") and notification permissions, then retry.',
        );
        setFollowed(await readAlertMatch().catch(() => null));
      } else {
        setNotice('Could not update alerts. Check your connection and try again.');
        setFollowed(await readAlertMatch().catch(() => null));
      }
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return { pushEnabled, pushBusy, handleTogglePush, notice, dismissNotice: () => setNotice('') };
}
