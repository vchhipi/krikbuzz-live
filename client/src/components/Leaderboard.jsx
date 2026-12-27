const TOP = 5;

function Row({ row, you }) {
  const emphasis = you ? 'bg-parchment px-gutter-sm' : '';
  return (
    <div className={`py-gutter-sm flex flex-wrap items-baseline justify-between gap-gutter-sm ${emphasis}`}>
      <div className="flex flex-wrap items-baseline gap-gutter-md">
        <span className={`font-headline text-headline-md tabular-nums ${row.rank === 1 ? 'text-tertiary italic' : you ? 'text-forest italic' : 'text-on-surface'}`}>
          {String(row.rank).padStart(2, '0')}
        </span>
        <span className={`font-body ${you ? 'text-body-md font-semibold text-forest' : row.rank === 1 ? 'text-body-lg font-semibold text-on-surface' : 'text-body-md font-medium text-on-surface'}`}>
          {row.name}
          {you ? ' (You)' : ''}
        </span>
        <span className="font-mono text-mono-sm text-muted">
          {row.correct}/{row.scored} calls
        </span>
      </div>
      <span className={`font-display text-headline-sm tabular-nums ${you ? 'text-forest' : 'text-on-surface'}`}>
        {row.points.toLocaleString()}
      </span>
    </div>
  );
}

export default function Leaderboard({ rows, error, loaded, user }) {
  const me = user ? rows.find((r) => r.user_id === user.id) : null;
  const top = rows.slice(0, TOP);
  const showMeBelow = me && me.rank > TOP;

  return (
    <section id="leaderboard" className="flex flex-col gap-gutter-md" aria-labelledby="board-title">
      <div className="flex items-baseline justify-between border-b border-outline pb-gutter-sm">
        <h2 id="board-title" className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
          Fan <span className="italic">Rankings</span>
        </h2>
        <span className="font-mono text-mono-sm text-muted">
          {rows.length} {rows.length === 1 ? 'fan' : 'fans'} called
        </span>
      </div>

      {error && (
        <p role="alert" className="font-body text-body-sm text-tertiary">
          Couldn&rsquo;t load the rankings: {error}
        </p>
      )}

      {!loaded && !error && (
        <div className="flex flex-col gap-gutter-sm" aria-label="Loading rankings">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-8 bg-parchment animate-pulse" />
          ))}
        </div>
      )}

      {loaded && rows.length === 0 && (
        <p className="font-body text-body-md text-muted">No one has called an over yet. The first scored over puts names on the board.</p>
      )}

      {rows.length > 0 && (
        <div className="divide-y divide-outline">
          {top.map((row) => (
            <Row key={row.user_id} row={row} you={user?.id === row.user_id} />
          ))}
          {showMeBelow && (
            <>
              <div className="py-gutter-xs text-center font-mono text-mono-sm text-muted" aria-hidden="true">…</div>
              <Row row={me} you />
            </>
          )}
        </div>
      )}

      {user && loaded && !me && (
        <p className="font-mono text-mono-sm text-muted">Your rank appears here once you have a scored call.</p>
      )}
    </section>
  );
}
