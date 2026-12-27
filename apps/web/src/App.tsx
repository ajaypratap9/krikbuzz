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
    <div className="min-h-screen bg-[#FAF9F6] text-[#18181B] pb-24 md:pb-12">
      {/* Top Light SaaS Header (BeUnwrapd 80% white glass + crisp #E4E4E7 hairline) */}
      <header className="sticky top-0 z-40 border-b border-[#E4E4E7]/90 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={jumpToLiveDemo}
            className="flex items-center gap-2.5 text-left"
          >
            <img
              src="/brand/krikbuzz-logo.svg"
              alt="Krikbuzz Live Logo"
              className="h-9 w-9 rounded-xl shadow-[0_1px_2px_0_rgba(0,0,0,0.08)]"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-head text-base font-bold tracking-tight text-[#111111] sm:text-lg">
                  Krikbuzz<span className="text-[#059669]">Live</span>
                </span>
                <span className="hidden rounded-full border border-[#A5F3FC] bg-[#CFFAFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#155E75] lg:inline">
                  Broadcast AI
                </span>
              </div>
              <p className="hidden text-[11px] text-[#71717A] sm:block">
                Sub-second WebSocket Cricket Engine
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {/* Permanent Live Demo Match Pill */}
            <button
              type="button"
              onClick={jumpToLiveDemo}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                matchId === 'demo' && activeTab === 'live'
                  ? 'border-[#A7F3D0] bg-[#D1FAE5] text-[#047857]'
                  : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#111111]'
              }`}
              title="Jump to always-live Demo match"
            >
              <Radio className="h-3.5 w-3.5 text-[#059669] animate-pulse" />
              <span>Live Demo</span>
            </button>

            {/* Demo / Referee Simulator Controls */}
            <button
              type="button"
              onClick={openInteractiveDemoControls}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3.5 text-xs font-semibold text-[#92400E] hover:bg-[#FDE68A] transition"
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
                className="hidden md:block max-w-[190px] truncate rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-xs font-semibold text-[#18181B] focus:border-[#18181B] focus:outline-none"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === 'demo' ? `DEMO: ${m.title}` : m.title}
                  </option>
                ))}
              </select>
            )}

            {user ? (
              <div className="flex items-center gap-1.5 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5">
                <UserCircle2 className="h-4 w-4 text-[#059669] shrink-0" />
                <span className="hidden max-w-[90px] truncate text-xs font-semibold text-[#111111] sm:inline">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="text-[#71717A] hover:text-red-600 transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[36px] rounded-full bg-[#18181B] px-4 text-xs font-semibold text-white hover:bg-[#27272A] shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] transition"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5">
        {/* Cold-Start / Error Reconnect Strip */}
        {live.error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-sm text-[#92400E] flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]"
          >
            <span>{live.error}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={jumpToLiveDemo}
                className="rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-3.5 py-1.5 text-xs font-semibold text-[#047857] hover:bg-[#A7F3D0]"
              >
                Live Demo
              </button>
              <button
                type="button"
                onClick={live.reconnectNow}
                className="rounded-full bg-[#18181B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#27272A]"
              >
                Retry Now
              </button>
            </div>
          </div>
        )}

        {/* Hero Scoreboard */}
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

        {/* Zero-CLS Live Per-Ball Animated Stage */}
        <BallEventStage latestBall={live.latestBall} />

        {/* Desktop Pill Tab Bar */}
        <nav
          aria-label="Match centre navigation"
          className="hidden md:flex items-center gap-1.5 rounded-2xl border border-[#E4E4E7] bg-white p-1.5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]"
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
                className={`flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#18181B] text-white shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)]'
                    : 'text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#18181B]'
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
        className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-6 border-t border-[#E4E4E7] bg-white/95 backdrop-blur-md md:hidden"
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
                active ? 'text-[#059669]' : 'text-[#71717A] hover:text-[#18181B]'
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
