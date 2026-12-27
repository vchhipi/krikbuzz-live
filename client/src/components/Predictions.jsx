import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { BUCKET_LABEL, ordinal } from '../format.js';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function Predictions({ matchId, user, refreshKey, onSignIn }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [pickError, setPickError] = useState(null);
  const [pending, setPending] = useState(null);

  const load = useCallback(() => {
    return api
      .currentPredictions(matchId)
      .then((res) => {
        setData(res);
        setLoadError(null);
      })
      .catch((err) => setLoadError(err.message));
  }, [matchId]);

  // Reload when the over changes or the signed-in user changes, and every ten seconds so other fans' calls show.
  useEffect(() => {
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [load, refreshKey]);

  async function pick(bucket) {
    if (!user) return onSignIn();
    if (!data || data.mine || pending) return;
    setPending(bucket);
    setPickError(null);
    try {
      await api.predict(matchId, data.target.innings, data.target.over, bucket);
      await load();
    } catch (err) {
      setPickError(err.message);
      await load();
    } finally {
      setPending(null);
    }
  }

  const target = data?.target;
  const mine = data?.mine ?? null;
  const total = data?.total ?? 0;

  let status = 'Sign in to call the over';
  if (user && mine) status = `Your call: ${BUCKET_LABEL[mine]} runs locked`;
  else if (user) status = 'Pick a range to lock your call';

  let lastLine = 'No scored overs yet';
  if (data?.lastResult) {
    const r = data.lastResult;
    lastLine = `Over ${r.over + 1}: ${r.runs} runs, ${r.points > 0 ? `+${r.points} pts` : 'no points'}`;
  }

  return (
    <section id="predictions" className="relative flex flex-col gap-gutter-md pb-gutter-lg border-b border-outline" aria-labelledby="predict-title">
      <div className="flex items-baseline justify-between">
        <div>
          <span className="font-mono text-mono-sm text-tertiary">
            {target ? `${target.label} • Locks when the over starts` : 'Loading the next over…'}
          </span>
          <h2 id="predict-title" className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            Call the <span className="italic">Over.</span>
          </h2>
        </div>
        {target && (
          <span className="font-display text-display-lg-mobile md:text-display-lg text-parchment select-none leading-none" aria-hidden="true">
            {target.over + 1}
          </span>
        )}
      </div>

      {loadError && !data && (
        <p role="alert" className="font-body text-body-md text-tertiary">
          Couldn&rsquo;t load the calls: {loadError}
        </p>
      )}

      {target && (
        <p className="font-body text-body-md text-muted">
          How many runs will come off {target.bowler || 'the bowler'}&rsquo;s {ordinal(target.over + 1)} over?
        </p>
      )}

      <div className="grid grid-cols-3 gap-gutter-sm" role="group" aria-label="Runs in the over">
        {BUCKETS.map((bucket) => {
          const selected = mine === bucket;
          const count = data?.counts?.[bucket] ?? 0;
          const share = total > 0 ? Math.round((count / total) * 100) : null;
          const isPending = pending === bucket;
          return (
            <button
              key={bucket}
              type="button"
              aria-pressed={selected}
              disabled={!data || Boolean(mine) || Boolean(pending)}
              onClick={() => pick(bucket)}
              className={`border py-gutter-md px-gutter-sm flex flex-col items-center gap-gutter-xs transition-colors duration-state-change cursor-pointer disabled:cursor-default ${
                selected ? 'border-forest bg-forest text-on-forest' : 'border-outline bg-surface hover:border-forest'
              }`}
            >
              <span className={`font-display text-headline-lg tabular-nums ${selected ? '' : 'text-on-surface'}`}>
                {BUCKET_LABEL[bucket]}
              </span>
              <span className={`font-mono text-mono-sm ${selected ? 'text-primary' : 'text-muted'}`}>
                {isPending ? 'Locking…' : share === null ? 'No calls yet' : `${share}% fans`}
              </span>
            </button>
          );
        })}
      </div>

      {pickError && (
        <p role="alert" className="font-mono text-mono-sm text-tertiary">
          {pickError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs font-mono text-mono-sm">
        <span className="text-forest font-semibold">{status}</span>
        <span className="text-success font-semibold">{lastLine}</span>
      </div>
    </section>
  );
}
