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
  X,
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
import { useWicketAlerts } from './hooks/useWicketAlerts';
import { api } from './lib/api';

type TabKey = 'live' | 'scorecard' | 'predict' | 'chat' | 'ask' | 'real';

const AUTH_STORAGE_KEY = 'krikbuzz_auth_v1';

export function App() {
  const [matches, setMatches] = useState<MatchOverview[]>([]);
  const [matchId, setMatchId] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('match');
    return requested && /^[a-z0-9_-]{1,100}$/i.test(requested) ? requested : 'demo';
  });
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
  const live = useMatchSocket(matchId);
  const matchTitle = live.match?.id === matchId ? live.match.title : matchId;
  const { pushEnabled, pushBusy, handleTogglePush, notice, dismissNotice } =
    useWicketAlerts(matchId, matchTitle, token, live.latestBall);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (matchId === 'demo') url.searchParams.delete('match');
    else url.searchParams.set('match', matchId);
    window.history.replaceState(window.history.state, '', url);
  }, [matchId]);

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

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
    { key: 'live', label: 'Live', icon: Activity },
    { key: 'scorecard', label: 'Scorecard', icon: ClipboardList },
    { key: 'predict', label: 'Predict', icon: Trophy },
    { key: 'chat', label: 'Chat', icon: MessageSquare },
    { key: 'ask', label: 'Ask AI', icon: Bot },
    { key: 'real', label: 'Real Cricket', icon: Globe2 },
  ];

  return (
    <div className="match-app min-h-screen bg-[#f5f5fa] text-[#18181B] pb-24 md:pb-12">
      {notice && (
        <div role="status" className="alert-toast">
          {notice}
          <button type="button" onClick={dismissNotice} aria-label="Dismiss alert"><X size={18} /></button>
        </div>
      )}
      <header className="match-mast">
        <div className="mast-inner">
          <button type="button" onClick={jumpToLiveDemo} className="wordmark" aria-label="Krikbuzz Live">
            <img src="/brand/krikbuzz-logo.svg" alt="" width="40" height="40" />
            <span>Krikbuzz<b>Live</b></span>
          </button>
          <div className="mast-actions">
            {/* Permanent Live Demo Match Pill */}
            <button
              type="button"
              onClick={jumpToLiveDemo}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${
                matchId === 'demo' && activeTab === 'live'
                  ? 'border-[#A7F3D0] bg-[#D1FAE5] text-[#047857]'
                  : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#111111]'
              }`}
              aria-label="Live Demo" title="Jump to always-live Demo match"
            >
              <Radio className="h-3.5 w-3.5 text-[#059669] animate-pulse" />
              <span>Live Demo</span>
            </button>

            {/* Demo / Referee Simulator Controls */}
            <button
              type="button"
              onClick={openInteractiveDemoControls}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3.5 text-xs font-semibold text-[#92400E] hover:bg-[#FDE68A] transition"
              aria-label="Demo Controls" title="Open Referee / Demo Ball Simulator"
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
                className="match-picker max-w-[190px] truncate rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-xs font-semibold text-[#18181B] focus:border-[#18181B] focus:outline-none"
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
      <main className="match-body">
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

        {/* Keep the delivery strip mounted across all event types. */}
        <BallEventStage latestBall={live.latestBall} />

        {/* Desktop navigation */}
        <nav
          aria-label="Match centre navigation"
          className="match-tabs hidden md:flex"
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
            <AskMatchPanel
              key={matchId + '-' + live.match?.cycle}
              matchId={matchId}
              matchTitle={matchTitle}
              token={token}
            />
          )}
        </section>
      </main>

      {/* Mobile Bottom Thumb Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="mobile-tabs fixed bottom-0 inset-x-0 z-40 grid grid-cols-6 border-t border-[#E4E4E7] bg-white/95 backdrop-blur-md md:hidden"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              aria-pressed={active}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition ${
                active ? 'text-[#059669]' : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{t.key === "real" ? "Cricket" : t.label}</span>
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
