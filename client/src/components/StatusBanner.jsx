// One place that explains a problem with the feed. Shown only when something is wrong.
export default function StatusBanner({ phase, connection, error, onRetry }) {
  if (phase === 'error') {
    return (
      <div role="alert" className="bg-tertiary text-on-tertiary px-gutter-md md:px-gutter-xl py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md font-body text-body-sm">
        <span>Couldn&rsquo;t load the match. {error}</span>
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-4 cursor-pointer">
          Try again
        </button>
      </div>
    );
  }

  if (connection === 'offline') {
    return (
      <div role="alert" className="bg-ink text-on-ink px-gutter-md md:px-gutter-xl py-gutter-sm font-body text-body-sm">
        The live feed has stopped responding. Refresh the page to reconnect.
      </div>
    );
  }

  if (connection === 'reconnecting') {
    return (
      <div role="status" className="bg-warning text-on-warning px-gutter-md md:px-gutter-xl py-gutter-sm font-body text-body-sm">
        Connection lost. Reconnecting, and any deliveries you missed will be replayed in order.
      </div>
    );
  }

  return null;
}
