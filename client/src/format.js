// Display helpers. They only describe what the server sent; they never invent a value.

// How a delivery is shown in the badge: the text and the colour family.
export function ballLabel(ball) {
  if (ball.wicket_kind) return { text: 'W', tone: 'wicket' };
  if (ball.extra_type === 'wide') return { text: 'Wd', tone: 'extra' };
  if (ball.extra_type === 'noball') return { text: 'Nb', tone: 'extra' };
  if (ball.extra_type === 'bye') return { text: 'B', tone: 'extra' };
  if (ball.extra_type === 'legbye') return { text: 'LB', tone: 'extra' };
  if (ball.runs_off_bat === 4) return { text: '4', tone: 'four' };
  if (ball.runs_off_bat === 6) return { text: '6', tone: 'six' };
  if (ball.runs_off_bat === 0) return { text: '•', tone: 'dot' };
  return { text: String(ball.runs_off_bat), tone: 'runs' };
}

// Badge classes for each tone, taken from the supplied design.
export const TONE_CLASS = {
  wicket: 'bg-ink text-on-ink font-display text-headline-sm',
  four: 'bg-primary text-on-primary font-display text-headline-sm',
  six: 'bg-forest text-on-forest font-display text-headline-sm',
  dot: 'border border-outline text-muted font-mono text-mono-md',
  runs: 'bg-surface text-on-surface border border-outline font-mono text-mono-md',
  extra: 'bg-parchment text-on-parchment border border-outline font-mono text-mono-sm',
};

export const isBoundary = (ball) => ball.runs_off_bat === 4 || ball.runs_off_bat === 6;

// "18.4" style. Illegal deliveries take the number of the next legal ball, as in the scorebook.
export function ballNumber(ball) {
  const legal = ball.legal_in_over ?? 0;
  const count = ball.is_legal ? legal : legal + 1;
  return `${ball.over + 1}.${count}`;
}

export function runsOf(ball) {
  return ball.runs_off_bat + (ball.extra_runs || 0);
}

export function ordinal(n) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
  return `${n}${suffix}`;
}

// "Updated 4s ago", refreshed by the caller's clock.
export function updatedText(lastUpdate, now) {
  if (!lastUpdate) return 'Waiting for the first delivery';
  const seconds = Math.max(0, Math.round((now - lastUpdate) / 1000));
  if (seconds < 1) return 'Updated just now';
  if (seconds < 60) return `Updated ${seconds}s ago`;
  return `Updated ${Math.floor(seconds / 60)}m ago`;
}

export function formatTime(iso) {
  const date = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const BUCKET_LABEL = { '0-5': '0–5', '6-10': '6–10', '11+': '11+' };
