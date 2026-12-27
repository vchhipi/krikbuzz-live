import { updatedText } from '../format.js';

function Stat({ label, value, tone = 'text-on-forest' }) {
  return (
    <div className="flex items-baseline gap-gutter-xs">
      <span className="font-mono text-mono-sm text-muted-dark">{label}</span>
      <span className={`font-mono text-mono-md tabular-nums ${tone}`}>{value}</span>
    </div>
  );
}

export default function MatchHero({ match, scoreboard, phase, lastUpdate, now, isAdmin, onSimulate, simulating, simError }) {
  const teams = match?.teams || [];
  const title = teams.length === 2 ? `${teams[0].name} vs ${teams[1].name}` : match?.title || 'Loading match…';

  let eyebrow = 'Waiting for the first delivery';
  if (scoreboard) {
    eyebrow = scoreboard.complete
      ? `${scoreboard.battingTeam} innings complete`
      : `Innings ${scoreboard.innings} • ${scoreboard.battingTeam} batting`;
  }

  let subline = 'The simulator bowls one delivery every three seconds. The feed fills as they arrive.';
  if (phase === 'loading') subline = 'Loading the match…';
  if (scoreboard && !scoreboard.complete && scoreboard.onStrike) {
    subline = `${scoreboard.onStrike} is on strike against ${scoreboard.nextBowler}, with ${scoreboard.nonStriker} at the other end.`;
  }
  if (scoreboard?.complete) subline = `${scoreboard.battingTeam} finished on ${scoreboard.runs}/${scoreboard.wickets}.`;

  const score = scoreboard ? `${scoreboard.runs}/${scoreboard.wickets}` : phase === 'loading' ? '…' : '0/0';
  const projection = scoreboard ? (scoreboard.complete ? scoreboard.runs : scoreboard.projectedTotal) : null;

  return (
    <section id="hero" className="relative bg-forest text-on-forest overflow-hidden pb-gutter-xl">
      <img
        src="/images/image_1.png"
        alt="Stadium under floodlights"
        className="absolute inset-0 w-full h-full object-cover opacity-35"
      />
      <div className="absolute inset-0 bg-ink opacity-55" aria-hidden="true" />

      <div className="relative z-10 max-w-[1440px] mx-auto px-gutter-md md:px-gutter-xl pt-gutter-xl pb-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-outline-dark pb-gutter-md mb-gutter-xl">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="font-mono text-mono-sm text-primary">{match?.series || 'Demo series'}</span>
            <span className="font-mono text-mono-sm text-muted-dark">{match?.venue || ''}</span>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="font-mono text-mono-sm text-muted-dark tabular-nums">{updatedText(lastUpdate, now)}</span>
            {isAdmin && (
              <button
                id="sim-ball-btn"
                type="button"
                onClick={onSimulate}
                disabled={simulating}
                className="font-body text-body-sm font-semibold bg-primary text-on-primary px-gutter-md py-gutter-xs hover:bg-surface hover:text-on-surface transition-colors duration-state-change cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                {simulating ? 'Bowling…' : 'Simulate next ball'}
              </button>
            )}
          </div>
        </div>
        {isAdmin && simError && (
          <p role="alert" className="font-mono text-mono-sm text-tertiary mb-gutter-md">{simError}</p>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 items-end gap-gutter-lg pb-gutter-lg">
          <div className="lg:col-span-7 flex flex-col gap-gutter-sm">
            <span className="font-mono text-mono-sm text-primary">{eyebrow}</span>
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-forest leading-none">
              {teams.length === 2 ? (
                <>
                  {teams[0].name} <span className="italic text-primary">vs</span> {teams[1].name}
                </>
              ) : (
                title
              )}
            </h1>
            <p className="font-body text-body-lg text-muted-dark max-w-prose mt-gutter-xs">{subline}</p>
          </div>

          <div className="lg:col-span-5 flex flex-col items-start lg:items-end text-left lg:text-right">
            <div className="flex items-baseline gap-gutter-md">
              <span className="font-mono text-mono-md text-primary">{scoreboard?.battingCode || '—'}</span>
              <span
                key={score}
                className="font-display text-display-score-mobile md:text-display-score text-on-forest tabular-nums leading-none score-reveal"
              >
                {score}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-lg mt-gutter-md pt-gutter-sm border-t border-outline-dark">
              <Stat label="Overs" value={scoreboard?.overs ?? '—'} />
              <Stat label="CRR" value={scoreboard ? scoreboard.runRate.toFixed(2) : '—'} tone="text-primary" />
              <Stat label={scoreboard?.complete ? 'Total' : 'Proj.'} value={projection ?? '—'} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
