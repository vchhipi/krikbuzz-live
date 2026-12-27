import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { formatTime } from '../format.js';

const AVATAR_TONES = [
  'bg-ink text-primary',
  'bg-ink text-on-forest',
  'bg-tertiary text-on-tertiary',
];

function initials(name) {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function describeError(err) {
  if (err.status === 429) return `Slow down. You can post again in ${err.retryAfter || 10}s.`;
  if (err.status === 422) return `Not posted: ${err.payload?.reason || 'the message was blocked by moderation.'}`;
  if (err.status === 503) return 'Chat moderation is unavailable right now, so your message was not posted.';
  if (err.status === 401) return 'Your session has ended. Sign in again to chat.';
  return err.message;
}

export default function ChatPanel({ matchId, messages, user, phase, onSignIn, onSent }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const streamRef = useRef(null);

  // Keep the newest message in view.
  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function send(event) {
    event.preventDefault();
    if (!user) return onSignIn();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const data = await api.sendChat(matchId, body);
      onSent(data.message);
      setText('');
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <section id="community" className="bg-forest text-on-forest p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-md" aria-labelledby="chat-title">
      <div className="flex items-center justify-between border-b border-outline-dark pb-gutter-sm">
        <div className="flex items-center gap-gutter-sm">
          <span className="inline-block w-2 h-2 rounded-full bg-primary animate-pulse" aria-hidden="true" />
          <h2 id="chat-title" className="font-headline text-headline-md text-on-forest">
            Mumbai North <span className="italic text-primary">Stand</span>
          </h2>
        </div>
        <span className="font-mono text-mono-sm text-muted-dark">Live chat</span>
      </div>

      <div ref={streamRef} className="flex flex-col gap-gutter-md max-h-[260px] overflow-y-auto pr-gutter-xs" role="log" aria-live="polite">
        {phase === 'loading' && messages.length === 0 && <p className="font-body text-body-sm text-muted-dark">Loading the stand…</p>}
        {phase !== 'loading' && messages.length === 0 && (
          <p className="font-body text-body-sm text-muted-dark">No messages yet. Be the first to talk to the stand.</p>
        )}
        {messages.map((m) => {
          const mine = user && m.user_id === user.id;
          return (
            <div key={m.id} className="flex items-start gap-gutter-sm">
              <span
                className={`inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0 font-mono text-label-sm ${AVATAR_TONES[m.user_id % AVATAR_TONES.length]}`}
                aria-hidden="true"
              >
                {initials(m.name)}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-gutter-sm">
                  <span className={`font-body text-body-sm font-semibold ${mine ? 'text-primary' : 'text-on-forest'}`}>
                    {m.name}
                    {mine ? ' (You)' : ''}
                  </span>
                  <span className="font-mono text-mono-sm text-muted-dark tabular-nums shrink-0">{formatTime(m.created_at)}</span>
                </div>
                <p className="font-body text-body-sm text-muted-dark break-words">{m.text}</p>
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="font-body text-body-sm text-primary">
          {error}
        </p>
      )}

      <form onSubmit={send} className="flex items-center gap-gutter-sm pt-gutter-sm border-t border-outline-dark">
        <label htmlFor="chat-input" className="sr-only">
          Message the stand
        </label>
        <input
          id="chat-input"
          type="text"
          value={text}
          maxLength={280}
          disabled={!user}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Say something to the stand…' : 'Sign in to join the stand'}
          className="flex-1 min-w-0 bg-ink text-on-ink placeholder-muted-dark border border-outline-dark px-gutter-md py-gutter-sm font-body text-body-sm focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || (user && !text.trim())}
          className="bg-primary text-on-primary px-gutter-md py-gutter-sm font-body text-label-lg hover:bg-surface hover:text-on-surface transition-colors duration-state-change cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {user ? (sending ? 'Sending…' : 'Send') : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
