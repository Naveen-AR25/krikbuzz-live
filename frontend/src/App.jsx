import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Radio, Sparkles, Trophy } from 'lucide-react';
import { AskAITab } from './components/AskAITab.jsx';
import { AuthModal } from './components/AuthModal.jsx';
import { ChatTab } from './components/ChatTab.jsx';
import { LiveFeedTab } from './components/LiveFeedTab.jsx';
import { PredictTab } from './components/PredictTab.jsx';
import { ScoreboardHeader } from './components/ScoreboardHeader.jsx';
import { ToastBar } from './components/ToastBar.jsx';
import { useMatchStream } from './hooks/useMatchStream.js';
import { API_URL, MATCH_ID } from './lib/config.js';

const TABS = [
  { id: 'live', label: 'Live Feed', Icon: Radio },
  { id: 'predict', label: 'Predict', Icon: Trophy },
  { id: 'chat', label: 'Fan Chat', Icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', Icon: Sparkles },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('live');
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simulateFeedback, setSimulateFeedback] = useState(null);
  const [highlightedSeq, setHighlightedSeq] = useState(null);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [toasts, setToasts] = useState([]);

  const desktopTabRefs = useRef([]);
  const mobileTabRefs = useRef([]);
  const activeTabRef = useRef(activeTab);

  useEffect(() => {
    activeTabRef.current = activeTab;
    if (activeTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [activeTab]);

  const pushToast = useCallback((kind, title, message) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, kind, title, message }, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleLiveEvent = useCallback(
    (event) => {
      if (event.type === 'ball') {
        if (event.event === 'W') {
          pushToast('wicket', 'WICKET!', `${event.bowler} dismisses ${event.batsman}`);
        } else if (event.event === '6') {
          pushToast('six', 'SIX!', `${event.batsman} launches it over the ropes`);
        } else if (event.event === '4') {
          pushToast('four', 'FOUR!', `${event.batsman} finds the boundary`);
        }
      } else if (event.type === 'over_complete') {
        pushToast(
          'points',
          `Over ${event.over} finished · ${event.runsInOver} runs`,
          `Bucket ${event.actualBucket} · Leaderboard updated`
        );
      } else if (event.type === 'chat') {
        if (activeTabRef.current !== 'chat') {
          setUnreadChatCount((count) => Math.min(99, count + 1));
        }
      }
    },
    [pushToast]
  );

  const {
    match,
    balls,
    chatMessages,
    leaderboard,
    myPredictions,
    lastSeq,
    connectionStatus,
    initialLoading,
    error,
    clearError,
    manualRefresh,
    addLocalPrediction,
  } = useMatchStream({ matchId: MATCH_ID, token, onLiveEvent: handleLiveEvent });

  // Quick numeric keyboard shortcuts (1-4) when not typing inside inputs
  useEffect(() => {
    function handleKeyDown(e) {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || authModalOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = Number.parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < TABS.length) {
        setActiveTab(TABS[idx].id);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authModalOpen]);

  function handleTabKeyDown(event, index, refsArray) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(TABS[nextIndex].id);
      refsArray.current[nextIndex]?.focus();
    }
  }

  function handleSelectBall(seq) {
    setActiveTab('live');
    setHighlightedSeq(seq);
    window.setTimeout(() => {
      setHighlightedSeq((current) => (current === seq ? null : current));
    }, 2800);
  }

  async function handleSimulateBall() {
    if (!token || user?.role !== 'admin') return;
    setSimulating(true);
    setSimulateFeedback(null);
    try {
      const res = await fetch(`${API_URL}/api/matches/${MATCH_ID}/simulate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setSimulateFeedback({
          ok: false,
          text: data.error || `Simulate failed (HTTP ${res.status}).`,
        });
        return;
      }
      setSimulateFeedback({
        ok: true,
        text: `Bowled seq #${data.ball?.seq} (${data.ball?.event})`,
      });
      window.setTimeout(() => setSimulateFeedback(null), 3000);
    } catch {
      setSimulateFeedback({ ok: false, text: 'Network error triggering ball.' });
    } finally {
      setSimulating(false);
    }
  }

  function handleAuthenticated(nextToken, nextUser) {
    setToken(nextToken);
    setUser(nextUser);
    setSimulateFeedback(null);
    pushToast('info', `Signed in as ${nextUser.name}`, `Role: ${nextUser.role}`);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setSimulateFeedback(null);
    pushToast('info', 'Signed out', 'You can continue watching the live score.');
  }

  return (
    <div className="min-h-screen bg-[#08120D] text-slate-100 pb-24 md:pb-10">
      <a
        href="#main-panel"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-emerald-500 focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#052e16]"
      >
        Skip to match content
      </a>

      <ToastBar toasts={toasts} onDismiss={dismissToast} />

      <ScoreboardHeader
        match={match}
        balls={balls}
        connectionStatus={connectionStatus}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onSimulateBall={() => void handleSimulateBall()}
        onSelectBall={handleSelectBall}
        simulating={simulating}
        simulateFeedback={simulateFeedback}
      />

      {/* Desktop horizontal tab bar */}
      <div className="hidden border-b border-emerald-950/80 bg-[#0B1711] md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2" role="tablist" aria-label="Match sections">
            {TABS.map(({ id, label, Icon }, idx) => {
              const active = activeTab === id;
              const badge = id === 'chat' && unreadChatCount > 0 && !active ? unreadChatCount : null;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    desktopTabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-desktop-${id}`}
                  aria-selected={active}
                  aria-controls="main-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => setActiveTab(id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx, desktopTabRefs)}
                  className={`inline-flex min-h-[48px] items-center gap-2 border-b-2 px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 whitespace-nowrap ${
                    active
                      ? 'border-emerald-400 text-emerald-300'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                  {badge !== null && (
                    <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-500 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#052e16]">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <span className="hidden text-[11px] text-slate-500 lg:inline">
            Shortcuts: 1–4 switch tabs
          </span>
        </div>
      </div>

      {/* Main Content Panel */}
      <main
        id="main-panel"
        role="tabpanel"
        aria-labelledby={`tab-desktop-${activeTab}`}
        className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6"
      >
        {activeTab === 'live' && (
          <LiveFeedTab
            balls={balls}
            loading={initialLoading}
            error={error}
            onDismissError={clearError}
            onRetry={manualRefresh}
            lastSeq={lastSeq}
            match={match}
            leaderboard={leaderboard}
            myPredictions={myPredictions}
            highlightedSeq={highlightedSeq}
            onJumpToPredict={() => setActiveTab('predict')}
            onJumpToAsk={() => setActiveTab('ask')}
          />
        )}

        {activeTab === 'predict' && (
          <PredictTab
            match={match}
            balls={balls}
            user={user}
            token={token}
            leaderboard={leaderboard}
            myPredictions={myPredictions}
            onOpenAuth={() => setAuthModalOpen(true)}
            onPredictionCreated={(pred) => {
              addLocalPrediction(pred);
              pushToast('info', `Prediction locked`, `Over ${pred.over} · ${pred.bucket} runs`);
            }}
            onJumpToLive={() => setActiveTab('live')}
            onSimulateBall={() => void handleSimulateBall()}
            simulating={simulating}
          />
        )}

        {activeTab === 'chat' && (
          <ChatTab
            messages={chatMessages}
            user={user}
            token={token}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeTab === 'ask' && <AskAITab match={match} />}
      </main>

      {/* Mobile thumb-zone bottom navigation bar */}
      <nav
        aria-label="Mobile match navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-emerald-950/90 bg-[#0A1610]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div
          className="grid grid-cols-4 items-center h-16"
          role="tablist"
          aria-label="Match sections"
        >
          {TABS.map(({ id, label, Icon }, idx) => {
            const active = activeTab === id;
            const badge = id === 'chat' && unreadChatCount > 0 && !active ? unreadChatCount : null;
            return (
              <button
                key={id}
                ref={(el) => {
                  mobileTabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="main-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => setActiveTab(id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx, mobileTabRefs)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400 ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {badge !== null && (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 font-mono-num text-[9px] font-bold text-[#052e16]">
                      {badge}
                    </span>
                  )}
                </span>
                <span className="tracking-tight whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
