import { useState } from 'react';
import { api } from '../api.js';

const CHIPS = [
  'Who is the top scorer?',
  "What's the current run rate?",
  'How many wickets have fallen?',
  'What happened in the last over?',
];

const INITIAL = {
  answer: 'Ask a question to see facts taken from the match data.',
  analysis: 'Analyst commentary appears here when the AI model is configured.',
};

export default function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [view, setView] = useState(INITIAL);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function ask(text) {
    const q = text.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.ask(matchId, q);
      setResult(data);
      setView({
        answer: data.answer,
        analysis: data.analysis
          ? data.analysis
          : data.grounded
            ? 'Analyst commentary is unavailable for this answer, so only the facts are shown.'
            : 'No analyst commentary, because this question is outside the match data.',
      });
    } catch (err) {
      setError(err.status === 429 && err.retryAfter ? `Too many questions. Try again in ${err.retryAfter}s.` : err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section id="ask-match" className="bg-parchment p-gutter-md md:p-gutter-xl flex flex-col gap-gutter-md" aria-labelledby="ask-title">
      <div className="flex flex-wrap items-baseline justify-between gap-gutter-sm border-b border-outline pb-gutter-sm">
        <h2 id="ask-title" className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-parchment">
          Ask the <span className="italic">Match.</span>
        </h2>
        <span className="font-mono text-mono-sm text-muted">Grounded in live telemetry</span>
      </div>

      <div className="flex flex-wrap gap-gutter-sm">
        {CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => ask(chip)}
            className="bg-surface text-on-surface border border-outline px-gutter-md py-gutter-xs font-body text-body-sm hover:border-forest hover:bg-forest hover:text-on-forest transition-colors duration-state-change cursor-pointer disabled:opacity-60"
          >
            {chip}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg py-gutter-md border-y border-outline" aria-live="polite">
        <div className="md:col-span-5 md:pr-gutter-md md:border-r border-outline flex flex-col gap-gutter-xs">
          <span className="font-mono text-mono-sm text-forest font-semibold">Factual Match Stats</span>
          <p className={`font-mono text-mono-md text-on-parchment tabular-nums ${loading ? 'animate-pulse' : ''}`}>
            {loading ? 'Checking the match data…' : view.answer}
          </p>
          {result && !result.grounded && (
            <span className="font-mono text-mono-sm text-muted">Not in the match data, so no figures are given.</span>
          )}
        </div>
        <div className="md:col-span-7 flex flex-col gap-gutter-xs">
          <span className="font-mono text-mono-sm text-muted">Analyst Commentary</span>
          <p className="font-body text-body-md text-on-parchment">{loading ? '' : view.analysis}</p>
        </div>
      </div>

      {error && (
        <p role="alert" className="font-mono text-mono-sm text-tertiary">
          {error}
        </p>
      )}

      <form
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
          setQuestion('');
        }}
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={200}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about the score, wickets, or the last over…"
          className="flex-1 bg-surface text-on-surface placeholder-muted border border-outline px-gutter-md py-gutter-sm font-body text-body-md focus:outline-none focus:border-forest focus-visible:ring-2 focus-visible:ring-forest"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="bg-forest text-on-forest px-gutter-lg py-gutter-sm font-body text-label-lg hover:bg-primary hover:text-on-primary transition-colors duration-state-change cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Ask analyst
        </button>
      </form>
    </section>
  );
}
