import { useState } from 'react';
import { ballLabel, ballNumber, isBoundary, runsOf, TONE_CLASS } from '../format.js';

const FILTERS = [
  { id: 'all', label: 'All deliveries' },
  { id: 'over', label: 'This over' },
  { id: 'key', label: 'Key moments' },
];

const SOURCE_LABEL = { llm: 'AI commentary', template: 'Auto line' };

// Newest first. Each completed over gets a summary line after its last delivery.
function buildRows(balls, withSummaries) {
  const groups = [];
  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.balls.push(ball);
    else groups.push({ key, over: ball.over, balls: [ball] });
  }

  const rows = [];
  for (const group of [...groups].reverse()) {
    for (const ball of [...group.balls].reverse()) rows.push({ kind: 'ball', ball });
    const legal = group.balls.filter((b) => b.is_legal);
    const complete = legal.some((b) => b.legal_in_over === 1) && legal.some((b) => b.legal_in_over === 6);
    if (withSummaries && complete) {
      rows.push({
        kind: 'over',
        over: group.over,
        runs: group.balls.reduce((sum, b) => sum + runsOf(b), 0),
        wickets: group.balls.filter((b) => b.wicket_kind).length,
      });
    }
  }
  return rows;
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-gutter-md py-gutter-md" aria-label="Loading deliveries">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-12 bg-parchment animate-pulse" />
      ))}
    </div>
  );
}

function Commentary({ ball }) {
  if (!ball.commentary) {
    return <span className="italic text-muted">Commentary is being written…</span>;
  }
  return ball.commentary;
}

function SourceTag({ source }) {
  const text = SOURCE_LABEL[source];
  return text ? <span className="font-mono text-mono-sm text-muted">{text}</span> : null;
}

function Wicket({ ball }) {
  return (
    <article className="my-gutter-md bg-tertiary text-on-tertiary p-gutter-lg flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <span className="font-mono text-mono-md font-semibold tabular-nums">{ballNumber(ball)}</span>
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-ink text-on-ink font-display text-headline-sm">W</span>
          <span className="font-mono text-mono-sm">Wicket • {ball.dismissed || ball.batter} out</span>
        </div>
        <span className="font-mono text-mono-sm">{ball.wicket_kind}</span>
      </div>
      <h3 className="font-headline text-headline-lg leading-none">
        <Commentary ball={ball} />
      </h3>
      <p className="font-body text-body-md">
        {ball.bowler} to {ball.batter}.
      </p>
    </article>
  );
}

function Featured({ ball }) {
  const label = ballLabel(ball);
  return (
    <article className="py-gutter-lg grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center">
      <div className="md:col-span-7 flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="font-mono text-mono-md text-on-surface tabular-nums">{ballNumber(ball)}</span>
          <span className={`inline-flex items-center justify-center w-7 h-7 rounded-full ${TONE_CLASS[label.tone]}`}>{label.text}</span>
          <SourceTag source={ball.commentary_source} />
        </div>
        <h3 className="font-headline text-headline-md text-on-surface leading-tight">
          <Commentary ball={ball} />
        </h3>
        <p className="font-body text-body-md text-muted">
          {ball.bowler} to {ball.batter}, {runsOf(ball)} {runsOf(ball) === 1 ? 'run' : 'runs'}.
        </p>
      </div>
      <div className="md:col-span-5">
        <img src="/images/image_2.png" alt="Illustrative photo of a batter playing a shot" className="w-full h-44 object-cover" />
        <span className="block font-mono text-mono-sm text-muted mt-gutter-xs">
          Ball {ballNumber(ball)} • {runsOf(ball)} runs
        </span>
      </div>
    </article>
  );
}

function Compact({ ball }) {
  const label = ballLabel(ball);
  return (
    <article className="py-gutter-md flex items-baseline gap-gutter-lg">
      <span className="font-mono text-mono-md text-muted tabular-nums w-12 shrink-0">{ballNumber(ball)}</span>
      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full shrink-0 ${TONE_CLASS[label.tone]}`}>{label.text}</span>
      <p className="font-body text-body-md text-on-surface">
        {ball.commentary ? (
          // The line already names the bowler and batter, so do not repeat them.
          <Commentary ball={ball} />
        ) : (
          <>
            <span className="font-semibold">
              {ball.bowler} to {ball.batter}:
            </span>{' '}
            <Commentary ball={ball} />
          </>
        )}{' '}
        <SourceTag source={ball.commentary_source} />
      </p>
    </article>
  );
}

function OverSummary({ row }) {
  return (
    <div className="py-gutter-md flex flex-wrap items-baseline justify-between gap-gutter-sm bg-parchment px-gutter-md">
      <span className="font-headline text-headline-md italic text-on-parchment">
        End of over {row.over + 1} — {row.runs} {row.runs === 1 ? 'run' : 'runs'}, {row.wickets} {row.wickets === 1 ? 'wicket' : 'wickets'}
      </span>
    </div>
  );
}

export default function BallFeed({ balls, phase }) {
  const [filter, setFilter] = useState('all');

  const latest = balls[balls.length - 1];
  const currentOver = latest ? `${latest.innings}:${latest.over}` : null;
  const featuredSeq = (() => {
    for (const ball of balls.slice(-4).reverse()) if (isBoundary(ball)) return ball.seq;
    return null;
  })();

  let visible = balls;
  if (filter === 'over') visible = balls.filter((b) => `${b.innings}:${b.over}` === currentOver);
  if (filter === 'key') visible = balls.filter((b) => b.wicket_kind || isBoundary(b));

  const rows = buildRows(visible, filter === 'all');

  return (
    <section id="commentary" className="flex flex-col gap-gutter-lg" aria-labelledby="feed-title">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md border-b border-outline pb-gutter-md">
        <div>
          <span className="font-mono text-mono-sm text-muted">Live Dispatch</span>
          <h2 id="feed-title" className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Ball by Ball
          </h2>
        </div>

        <div role="tablist" aria-label="Commentary filters" className="flex items-center gap-gutter-lg">
          {FILTERS.map((f) => {
            const selected = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilter(f.id)}
                className={`font-body text-label-lg pb-1 cursor-pointer transition-colors duration-state-change ${
                  selected ? 'text-on-surface border-b-2 border-forest' : 'text-muted hover:text-on-surface'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {phase === 'loading' && balls.length === 0 && <Skeleton />}

      {phase !== 'loading' && balls.length === 0 && (
        <p className="font-body text-body-md text-muted py-gutter-lg">
          No deliveries yet. The simulator bowls one every three seconds, and each one appears here as it is bowled.
        </p>
      )}

      {balls.length > 0 && rows.length === 0 && (
        <p className="font-body text-body-md text-muted py-gutter-lg">Nothing matches this filter yet.</p>
      )}

      {rows.length > 0 && (
        <div className="flex flex-col divide-y divide-outline" role="feed" aria-live="polite">
          {rows.map((row) => {
            if (row.kind === 'over') return <OverSummary key={`over-${row.over}-${row.runs}`} row={row} />;
            const { ball } = row;
            if (ball.wicket_kind) return <Wicket key={ball.seq} ball={ball} />;
            if (ball.seq === featuredSeq) return <Featured key={ball.seq} ball={ball} />;
            return <Compact key={ball.seq} ball={ball} />;
          })}
        </div>
      )}
    </section>
  );
}
