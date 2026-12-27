import type { MatchOverview, PublicUser, RealCricketMatch } from '@krikbuzz/shared';
import {
  Activity,
  Bot,
  ClipboardList,
  Globe2,
  LogOut,
  MessageSquare,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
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

  const refreshMatches = () => {
    api
      .listMatches()
      .then((res) => setMatches(res.matches))
      .catch(() => undefined);
  };

  useEffect(() => {
    refreshMatches();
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

  function jumpToLiveDemo() {
    setMatchId('demo');
    setActiveTab('live');
  }

  function openInteractiveDemoControls() {
    if (user?.role === 'admin' && token) {
      setAdminDrawerOpen(true);
      return;
    }
    setAuthModalOpen(true);
  }

  async function handleSimulateRealMatch(realMatch: RealCricketMatch) {
    if (user?.role !== 'admin' || !token) {
      setAuthModalOpen(true);
      return;
    }

    const slug = `real_${realMatch.id.slice(0, 8)}`;
    try {
      await api.createMatch(token, {
        id: slug,
        title: `${realMatch.home.name ?? 'Home'} vs ${realMatch.away.name ?? 'Away'}`,
        maxOvers: 20,
        teamAName: realMatch.home.name ?? 'Home XI',
        teamAShort: realMatch.home.short_name ?? undefined,
        teamBName: realMatch.away.name ?? 'Away XI',
        teamBShort: realMatch.away.short_name ?? undefined,
        externalMatchId: realMatch.id,
      });
      refreshMatches();
      setMatchId(slug);
      setActiveTab('live');
      setAdminDrawerOpen(true);
    } catch {
      setMatchId('demo');
      setActiveTab('live');
    }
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
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={jumpToLiveDemo}
            className="flex items-center gap-2.5 text-left"
          >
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
                <span className="hidden rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 lg:inline">
                  Broadcast AI
                </span>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Sub-second WebSocket Cricket Engine
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {/* Permanent Live Demo Match Quick Button */}
            <button
              type="button"
              onClick={jumpToLiveDemo}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition ${
                matchId === 'demo' && activeTab === 'live'
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-emerald-400/50 hover:text-emerald-300'
              }`}
              title="Jump to always-live Demo match"
            >
              <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
              <span>Live Demo</span>
            </button>

            {/* Interactive Demo / Referee Controls Button */}
            <button
              type="button"
              onClick={openInteractiveDemoControls}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
              title="Open Referee / Demo Ball Simulator"
            >
              {user?.role === 'admin' ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <SlidersHorizontal className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {user?.role === 'admin' ? 'Referee Sim' : 'Demo Controls'}
              </span>
            </button>

            {matches.length > 1 && (
              <select
                aria-label="Select match"
                value={matchId}
                onChange={(e) => {
                  setMatchId(e.target.value);
                  setActiveTab('live');
                }}
                className="hidden md:block max-w-[190px] truncate rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-emerald-400 focus:outline-none"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === 'demo' ? `DEMO: ${m.title}` : m.title}
                  </option>
                ))}
              </select>
            )}

            {user ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-2.5 py-1.5">
                <UserCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="hidden max-w-[90px] truncate text-xs font-semibold text-white sm:inline">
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
                className="min-h-[36px] rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition shadow-lg shadow-emerald-500/15"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5">
        {/* Error / Cold-Start Reconnect State */}
        {live.error && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100 flex flex-wrap items-center justify-between gap-3"
          >
            <span>{live.error}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={jumpToLiveDemo}
                className="rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                Live Demo
              </button>
              <button
                type="button"
                onClick={live.reconnectNow}
                className="rounded-xl bg-amber-500/20 px-3.5 py-1.5 text-xs font-bold hover:bg-amber-500/30"
              >
                Retry Now
              </button>
            </div>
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

        {/* Zero-CLS Live Per-Ball Animated Stadium Stage */}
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
            <RealCricketHub
              onSelectPlayer={(id, name) => setSelectedPlayer({ id, name })}
              onSimulateRealMatch={(m) => void handleSimulateRealMatch(m)}
            />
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
