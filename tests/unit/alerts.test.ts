import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeAlerts,
  readAlertMatch,
  showLocalWicketNotification,
} from '../../apps/web/src/hooks/useWicketAlerts.js';
import { api } from '../../apps/web/src/lib/api.js';

vi.mock('../../apps/web/src/lib/api.js', () => ({
  api: { pushVapidKey: vi.fn(), pushSubscribe: vi.fn(), pushStatus: vi.fn(), pushUnsubscribe: vi.fn() },
}));
const sub = {
  endpoint: 'https://push.example.test/abc',
  options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
  toJSON: () => ({ endpoint: 'https://push.example.test/abc', keys: { auth: 'auth', p256dh: 'test' } }),
  unsubscribe: vi.fn().mockResolvedValue(true),
};
const manager = { subscribe: vi.fn(), getSubscription: vi.fn() };
const notifications = { permission: 'granted', requestPermission: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  notifications.permission = 'granted';
  vi.stubGlobal('Notification', notifications);
  vi.stubGlobal('window', {
    isSecureContext: true,
    Notification: notifications,
    PushManager: manager,
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: manager }) } });
  vi.mocked(api.pushVapidKey).mockResolvedValue({ publicKey: 'AQID' });
  manager.getSubscription.mockResolvedValue(null);
  manager.subscribe.mockResolvedValue(sub);
});
afterEach(() => vi.unstubAllGlobals());

describe('Match wicket alerts', () => {
  it('requests permission immediately and handles denial visibly', async () => {
    notifications.permission = 'default';
    notifications.requestPermission.mockResolvedValue('denied');
    const pending = changeAlerts('demo', null, false);
    expect(notifications.requestPermission).toHaveBeenCalledOnce();
    expect(await pending).toContain('blocked');
    expect(manager.subscribe).not.toHaveBeenCalled();
  });
  it('uses the server key and saves the selected match', async () => {
    expect(await changeAlerts('match-b', null, false)).toBeNull();
    expect(manager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([1, 2, 3]),
    });
    expect(api.pushSubscribe).toHaveBeenCalledWith('match-b', sub.toJSON(), null);
  });
  it('checks server state and rebinds the same endpoint on switching', async () => {
    manager.getSubscription.mockResolvedValue(sub);
    vi.mocked(api.pushStatus).mockResolvedValue({ matchId: 'match-a' });
    expect(await readAlertMatch()).toBe('match-a');
    await changeAlerts('match-b', null, false);
    expect(api.pushSubscribe).toHaveBeenCalledWith('match-b', sub.toJSON(), null);
    expect(sub.unsubscribe).not.toHaveBeenCalled();
    await changeAlerts('match-b', null, true);
    expect(api.pushUnsubscribe).toHaveBeenCalledWith(sub.endpoint);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
  });
  it('rolls back a new browser subscription when the server rejects it', async () => {
    vi.mocked(api.pushSubscribe).mockRejectedValueOnce(new Error('offline'));
    await expect(changeAlerts('demo', null, false)).rejects.toThrow('offline');
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
  });
  it('replaces a stale subscription after server key rotation', async () => {
    manager.getSubscription.mockResolvedValue(sub);
    vi.mocked(api.pushVapidKey).mockResolvedValue({ publicKey: 'BAUG' });
    await changeAlerts('demo', null, false);
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(manager.subscribe).toHaveBeenCalledOnce();
  });
  it('shows local wicket notifications via service worker and falls back cleanly', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: manager, showNotification }) } });
    await showLocalWicketNotification({
      matchId: 'demo',
      cycle: 1,
      seq: 7,
      isWicket: true,
      batsmanName: 'Virat Kohli',
      dismissedBatterName: 'Virat Kohli',
      dismissalText: 'b Bumrah',
      scoreboard: {
        activeSummary: { battingTeamShort: 'RCB', runs: 42, wickets: 2, overs: '5.3' },
      },
    } as never);
    expect(showNotification).toHaveBeenCalledOnce();
    expect(showNotification.mock.calls[0]?.[0]).toContain('WICKET! Virat Kohli OUT');
    expect(showNotification.mock.calls[0]?.[1]?.body).toContain('RCB 42/2 (5.3 ov)');
  });
});
