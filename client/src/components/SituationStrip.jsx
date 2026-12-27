import { ballLabel, TONE_CLASS } from '../format.js';

function Batter({ label, name, figures, starred }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-mono-sm text-muted">{label}</span>
      <div className="flex flex-wrap items-baseline gap-gutter-sm">
        <span className="font-headline text-headline-md text-on-parchment">{name || '—'}</span>
        {figures && (
          <span className="font-display text-headline-sm text-forest tabular-nums">
            {figures.runs}
            {starred ? '*' : ''} ({figures.balls})
          </span>
        )}
      </div>
    </div>
  );
}

export default function SituationStrip({ scoreboard, recentBalls }) {
  const figureOf = (name) => scoreboard?.batters.find((b) => b.name === name);
  const onStrike = scoreboard && !scoreboard.complete ? scoreboard.onStrike : null;
  const nonStriker = scoreboard && !scoreboard.complete ? scoreboard.nonStriker : null;
  const bowler = scoreboard && !scoreboard.complete ? scoreboard.nextBowler : null;
  const bowlerFigures = scoreboard?.nextBowlerFigures;
  const last6 = recentBalls.slice(-6);

  return (
    <div className="relative z-20 max-w-[1360px] mx-gutter-md md:mx-auto -mt-gutter-lg bg-parchment text-on-parchment border border-outline px-gutter-md md:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-lg">
      <div className="flex flex-wrap items-center gap-gutter-md md:gap-gutter-xl">
        {scoreboard?.complete ? (
          <p className="font-headline text-headline-sm text-on-parchment">
            {scoreboard.battingTeam} innings complete at {scoreboard.runs}/{scoreboard.wickets}
          </p>
        ) : (
          <>
            <Batter label="On strike" name={onStrike} figures={figureOf(onStrike)} starred />
            <div className="h-8 w-px bg-outline hidden md:block" aria-hidden="true" />
            <Batter label="Non-striker" name={nonStriker} figures={figureOf(nonStriker)} />
            <div className="h-8 w-px bg-outline hidden md:block" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="font-mono text-mono-sm text-muted">Bowling next</span>
              <div className="flex flex-wrap items-baseline gap-gutter-sm">
                <span className="font-body text-body-lg font-medium text-on-parchment">{bowler || '—'}</span>
                {bowlerFigures && (
                  <span className="font-mono text-mono-md text-muted tabular-nums">
                    {bowlerFigures.overs}-{bowlerFigures.runs}-{bowlerFigures.wickets}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-gutter-sm">
        <span className="font-mono text-mono-sm text-muted mr-gutter-xs">Last 6</span>
        <div className="flex items-center gap-gutter-xs flex-wrap" aria-label="Last six deliveries">
          {last6.length === 0 && <span className="font-mono text-mono-sm text-muted">None yet</span>}
          {last6.map((ball) => {
            const label = ballLabel(ball);
            return (
              <span
                key={ball.seq}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-full ${TONE_CLASS[label.tone]}`}
                title={`Delivery ${ball.seq}`}
              >
                {label.text}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
