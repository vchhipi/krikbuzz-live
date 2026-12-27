const SIGNAL = {
  live: { dot: 'bg-primary', text: 'On air', tone: 'text-primary' },
  connecting: { dot: 'bg-muted-dark', text: 'Connecting', tone: 'text-muted-dark' },
  reconnecting: { dot: 'bg-warning', text: 'Reconnecting', tone: 'text-warning' },
  offline: { dot: 'bg-tertiary', text: 'Offline', tone: 'text-tertiary' },
};

function initials(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export default function Masthead({ connection, user, points, onSignIn, onSignOut }) {
  const signal = SIGNAL[connection] || SIGNAL.connecting;

  return (
    <header className="sticky top-0 z-40 bg-forest text-on-forest border-b border-outline-dark">
      <div className="max-w-[1440px] mx-auto px-gutter-md md:px-gutter-xl py-gutter-md flex items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-md min-w-0">
          <a
            href="#hero"
            className="font-headline text-headline-md tracking-tight text-on-forest hover:text-primary transition-colors duration-state-change whitespace-nowrap"
          >
            Krikbuzz <span className="italic text-primary">Live</span>
          </a>
          <span
            className={`inline-flex items-center gap-gutter-xs font-mono text-mono-sm whitespace-nowrap ${signal.tone}`}
            role="status"
          >
            <span className={`inline-block w-2 h-2 rounded-full ${signal.dot} ${connection === 'live' ? 'animate-pulse' : ''}`} aria-hidden="true" />
            <span>{signal.text}</span>
          </span>
        </div>

        <nav aria-label="Primary" className="hidden lg:flex items-center gap-gutter-xl">
          <a href="#hero" className="font-body text-label-lg text-primary border-b border-primary pb-0.5">Matches</a>
          <a href="#predictions" className="font-body text-label-lg text-muted-dark hover:text-on-forest transition-colors duration-state-change">Predictions</a>
          <a href="#leaderboard" className="font-body text-label-lg text-muted-dark hover:text-on-forest transition-colors duration-state-change">Leaderboard</a>
          <a href="#community" className="font-body text-label-lg text-muted-dark hover:text-on-forest transition-colors duration-state-change">Community</a>
        </nav>

        <div className="flex items-center gap-gutter-sm">
          {user ? (
            <>
              <span className="font-mono text-mono-sm text-muted-dark tabular-nums hidden sm:inline">
                {points === null ? '— pts' : `${points.toLocaleString()} pts`}
              </span>
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-primary text-on-primary font-mono text-label-md" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="font-body text-body-sm text-on-forest hidden sm:inline">{user.name}</span>
              <button
                type="button"
                onClick={onSignOut}
                className="font-body text-body-sm text-muted-dark hover:text-on-forest cursor-pointer"
              >
                Sign out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="font-body text-label-lg bg-primary text-on-primary px-gutter-md py-gutter-xs hover:bg-surface hover:text-on-surface transition-colors duration-state-change cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
