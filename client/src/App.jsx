import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { MATCH_ID, useLiveMatch } from './useLiveMatch.js';
import { useAuth } from './useAuth.js';
import { useLeaderboard } from './useLeaderboard.js';
import Masthead from './components/Masthead.jsx';
import StatusBanner from './components/StatusBanner.jsx';
import MatchHero from './components/MatchHero.jsx';
import SituationStrip from './components/SituationStrip.jsx';
import BallFeed from './components/BallFeed.jsx';
import AskPanel from './components/AskPanel.jsx';
import Predictions from './components/Predictions.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import ChatPanel from './components/ChatPanel.jsx';
import AuthDialog from './components/AuthDialog.jsx';

export default function App() {
  const live = useLiveMatch();
  const auth = useAuth();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState(null);

  const { scoreboard, balls } = live;
  const isAdmin = auth.user?.role === 'admin';

  // Clock for the "Updated Xs ago" text.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Predictions and standings change when the over changes, or when the signed-in user changes.
  const refreshKey = [
    auth.user?.id ?? 'anon',
    scoreboard?.innings ?? 0,
    scoreboard?.currentOver ?? -1,
    Math.floor((scoreboard?.legalBalls ?? 0) / 6),
  ].join(':');
  const board = useLeaderboard(refreshKey);

  const openSignIn = useCallback(() => setDialogOpen(true), []);
  const closeDialog = useCallback(() => setDialogOpen(false), []);

  async function simulateNext() {
    setSimulating(true);
    setSimError(null);
    try {
      await api.simulate(MATCH_ID, 'next');
    } catch (err) {
      setSimError(err.message);
    } finally {
      setSimulating(false);
    }
  }

  const points = auth.user ? board.rows.find((r) => r.user_id === auth.user.id)?.points ?? 0 : null;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface font-body antialiased paper-grain">
      <Masthead
        connection={live.connection}
        user={auth.user}
        points={points}
        onSignIn={openSignIn}
        onSignOut={auth.signOut}
      />

      <StatusBanner phase={live.phase} connection={live.connection} error={live.error} onRetry={live.retry} />

      <MatchHero
        match={live.match}
        scoreboard={scoreboard}
        phase={live.phase}
        lastUpdate={live.lastUpdate}
        now={now}
        isAdmin={isAdmin}
        onSimulate={simulateNext}
        simulating={simulating}
        simError={simError}
      />

      <SituationStrip scoreboard={scoreboard} recentBalls={balls} />

      <main className="max-w-[1440px] w-full mx-auto px-gutter-md md:px-gutter-xl py-section grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        <div className="lg:col-span-7 flex flex-col gap-section min-w-0">
          <BallFeed balls={balls} phase={live.phase} />
          <AskPanel matchId={MATCH_ID} />
        </div>

        <div className="lg:col-span-5 flex flex-col gap-section min-w-0">
          <Predictions matchId={MATCH_ID} user={auth.user} refreshKey={refreshKey} onSignIn={openSignIn} />
          <Leaderboard rows={board.rows} error={board.error} loaded={board.loaded} user={auth.user} />
          <ChatPanel
            matchId={MATCH_ID}
            messages={live.messages}
            user={auth.user}
            phase={live.phase}
            onSignIn={openSignIn}
            onSent={live.pushMessage}
          />
        </div>
      </main>

      <footer className="border-t border-outline bg-parchment text-muted">
        <div className="max-w-[1440px] mx-auto px-gutter-md md:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm">
          <span>Krikbuzz Live • Cricket as a Culture</span>
          <span>{live.match?.venue ? `${live.match.venue} • ${live.match.title}` : 'Simulated match'}</span>
        </div>
      </footer>

      <AuthDialog
        open={dialogOpen}
        onClose={closeDialog}
        onSignIn={auth.signIn}
        onSignUp={auth.signUp}
      />
    </div>
  );
}
