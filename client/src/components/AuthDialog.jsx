import { useEffect, useState } from 'react';

export default function AuthDialog({ open, onClose, onSignIn, onSignUp }) {
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Start every opening from a clean sign-in form, so a previous sign-up does not carry over.
  useEffect(() => {
    if (open) {
      setMode('signin');
      setError(null);
      setPassword('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signup') await onSignUp(name.trim(), email.trim(), password);
      else await onSignIn(email.trim(), password);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const fieldClass =
    'w-full bg-surface text-on-surface border border-outline px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:border-forest focus-visible:ring-2 focus-visible:ring-forest';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-gutter-md" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="auth-title" className="w-full max-w-md bg-surface text-on-surface p-gutter-xl flex flex-col gap-gutter-md">
        <div className="flex items-baseline justify-between border-b border-outline pb-gutter-sm">
          <h2 id="auth-title" className="font-headline text-headline-md">
            {mode === 'signin' ? (
              <>
                Sign <span className="italic">in</span>
              </>
            ) : (
              <>
                Join the <span className="italic">stand</span>
              </>
            )}
          </h2>
          <button type="button" onClick={onClose} className="font-mono text-mono-sm text-muted hover:text-on-surface cursor-pointer">
            Close
          </button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-gutter-md">
          {mode === 'signup' && (
            <label className="flex flex-col gap-gutter-xs font-mono text-mono-sm text-muted">
              Display name
              <input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
            </label>
          )}
          <label className="flex flex-col gap-gutter-xs font-mono text-mono-sm text-muted">
            Email
            <input className={fieldClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" autoFocus />
          </label>
          <label className="flex flex-col gap-gutter-xs font-mono text-mono-sm text-muted">
            Password
            <input
              className={fieldClass}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </label>

          {error && (
            <p role="alert" className="font-body text-body-sm text-tertiary">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="bg-forest text-on-forest px-gutter-lg py-gutter-sm font-body text-label-lg hover:bg-primary hover:text-on-primary transition-colors duration-state-change cursor-pointer disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin');
            setError(null);
          }}
          className="font-body text-body-sm text-forest underline underline-offset-4 self-start cursor-pointer"
        >
          {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  );
}
