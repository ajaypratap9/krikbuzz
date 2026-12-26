import type { MatchOverview, PublicUser } from '@krikbuzz/shared';
import {
  Activity,
  Bot,
  ClipboardList,
  Globe2,
  LogOut,
  MessageSquare,
  ShieldCheck,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminDrawer } from './components/AdminDrawer';
import { AskMatchPanel } from './components/AskMatchPanel';
import { AuthModal } from './components/AuthModal';
import { BallEventStage } from './components/BallEventStage';
import { ChatPanel } from './components/ChatPanel';
import { LiveFeedPanel } from './components/LiveFeedPanel';
import { PlayerCareerModal } from './components/PlayerCareerModal';
import { PredictionsPanel } from './components/PredictionsPanel';
import { RealCricketHub } from './components/RealCricketHub';
import { ScorecardPanel } from './components/ScorecardPanel';
import { ScoreboardHeader } from './components/ScoreboardHeader';
import { FeedSkeleton, ScoreboardSkeleton } from './components/Skeletons';
import { useMatchSocket } from './hooks/useMatchSocket';
import { api } from './lib/api';

type TabKey = 'live' | 'scorecard' | 'predict' | 'chat' | 'ask' | 'real';

const AUTH_STORAGE_KEY = 'krikbuzz_auth_v1';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function App() {
  const [matches, setMatches] = useState<MatchOverview[]>([]);
  const [matchId, setMatchId] = useState<string>('demo');
  const [activeTab, setActiveTab] = useState<TabKey>('live');

  const [token, setToken] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as { token: string }).token : null;
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<PublicUser | null>(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as { user: PublicUser }).user : null;
    } catch {
      return null;
    }
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<{ id: string; name: string } | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const live = useMatchSocket(matchId);

  useEffect(() => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!token) return;
    api
      .me(token)
      .then((res) => setUser(res.user))
      .catch(() => {
        setToken(null);
        setUser(null);
        localStorage.removeItem(AUTH_STORAGE_KEY);
      });
  }, [token]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setPushEnabled(Boolean(sub)))
      .catch(() => undefined);
  }, []);

  function handleAuthenticated(nextToken: string, nextUser: PublicUser) {
    setToken(nextToken);
    setUser(nextUser);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: nextToken, user: nextUser }));
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setAdminDrawerOpen(false);
  }

  async function handleTogglePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      alert('Web Push notifications are not supported in this browser.');
      return;
    }
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await api.pushUnsubscribe(existing.endpoint).catch(() => undefined);
        await existing.unsubscribe();
        setPushEnabled(false);
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        return;
      }
      const { publicKey } = await api.pushVapidKey();
      const keyBytes = urlBase64ToUint8Array(publicKey);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes as unknown as BufferSource,
      });
      await api.pushSubscribe(matchId, sub.toJSON(), token);
      setPushEnabled(true);
    } catch {
      // Ignore user cancellation
    } finally {
      setPushBusy(false);
    }
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
    { key: 'live', label: 'Live', icon: Activity },
    { key: 'scorecard', label: 'Scorecard', icon: ClipboardList },
    { key: 'predict', label: 'Predict', icon: Trophy },
    { key: 'chat', label: 'Chat', icon: MessageSquare },
    { key: 'ask', label: 'Ask AI', icon: Bot },
    { key: 'real', label: 'Real Cricket', icon: Globe2 },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 pb-24 md:pb-10">
      {/* Top Broadcast Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0B0F17]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src="/brand/krikbuzz-logo.svg"
              alt="Krikbuzz Live Logo"
              className="h-9 w-9 rounded-xl shadow-lg shadow-emerald-500/10"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                  Krikbuzz<span className="text-emerald-400">Live</span>
                </span>
                <span className="hidden rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 sm:inline">
                  Broadcast AI
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Sub-second WebSocket Cricket Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {matches.length > 1 && (
              <select
                aria-label="Select match"
                value={matchId}
                onChange={(e) => setMatchId(e.target.value)}
                className="hidden sm:block rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-emerald-400 focus:outline-none"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === 'demo' ? `LIVE: ${m.title}` : m.title}
                  </option>
                ))}
              </select>
            )}

            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setAdminDrawerOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
              >
                <ShieldCheck className="h-4 w-4" />
                <span className="hidden sm:inline">Referee</span>
              </button>
            )}

            {user ? (
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-1.5">
                <UserCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="max-w-[100px] truncate text-xs font-semibold text-white">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="text-slate-400 hover:text-red-300 transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[38px] rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition shadow-lg shadow-emerald-500/15"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5">
        {/* Error State */}
        {live.error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-200 flex items-center justify-between"
          >
            <span>{live.error}</span>
            <button
              type="button"
              onClick={live.reconnectNow}
              className="rounded-xl bg-red-500/20 px-4 py-1.5 text-xs font-bold hover:bg-red-500/30"
            >
              Retry
            </button>
          </div>
        )}

        {/* Sticky / Hero Scoreboard */}
        {live.loading || !live.match || !live.scoreboard ? (
          <ScoreboardSkeleton />
        ) : (
          <ScoreboardHeader
            match={live.match}
            scoreboard={live.scoreboard}
            connectionState={live.connectionState}
            isOfflineCached={live.isOfflineCached}
            offlineSavedAt={live.offlineSavedAt}
            instanceId={live.instanceId}
            latencyMs={live.latencyMs}
            lastSeq={live.lastSeq}
            pushEnabled={pushEnabled}
            pushBusy={pushBusy}
            onTogglePush={() => void handleTogglePush()}
            onReconnect={live.reconnectNow}
            onSelectPlayer={(id, name) => setSelectedPlayer({ id, name })}
          />
        )}

        {/* Live Per-Ball Animated Stadium Stage */}
        <BallEventStage latestBall={live.latestBall} />

        {/* Desktop Tab Bar */}
        <nav
          aria-label="Match centre navigation"
          className="hidden md:flex items-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-1.5"
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.key)}
                className={`flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Panel */}
        <section aria-live="off">
          {activeTab === 'real' ? (
            <RealCricketHub onSelectPlayer={(id, name) => setSelectedPlayer({ id, name })} />
          ) : live.loading || !live.scoreboard ? (
            <FeedSkeleton />
          ) : activeTab === 'live' ? (
            <LiveFeedPanel
              scoreboard={live.scoreboard}
              balls={live.balls}
              inningsSummaries={live.inningsSummaries}
            />
          ) : activeTab === 'scorecard' ? (
            <ScorecardPanel
              scoreboard={live.scoreboard}
              onSelectPlayer={(id, name) => setSelectedPlayer({ id, name })}
            />
          ) : activeTab === 'predict' ? (
            <PredictionsPanel
              matchId={matchId}
              scoreboard={live.scoreboard}
              leaderboard={live.leaderboard}
              user={user}
              token={token}
              lastOverScoredBanner={live.lastOverScoredBanner}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          ) : activeTab === 'chat' ? (
            <ChatPanel
              matchId={matchId}
              messages={live.chatMessages}
              user={user}
              token={token}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          ) : (
            <AskMatchPanel matchId={matchId} token={token} />
          )}
        </section>
      </main>

      {/* Mobile Bottom Thumb Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-6 border-t border-slate-800 bg-[#0B0F17]/95 backdrop-blur-xl md:hidden"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition ${
                active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      {user?.role === 'admin' && token && (
        <AdminDrawer
          open={adminDrawerOpen}
          matchId={matchId}
          token={token}
          onClose={() => setAdminDrawerOpen(false)}
        />
      )}

      <PlayerCareerModal
        playerId={selectedPlayer?.id ?? null}
        playerName={selectedPlayer?.name ?? ''}
        onClose={() => setSelectedPlayer(null)}
      />
    </div>
  );
}
