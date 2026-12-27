// Everything that talks to the LLM: commentary, moderation and the analyst line for Ask the Match.
// The model only ever sees facts we already computed. Its numbers are checked against those facts,
// and if the model is slow, down or unconfigured, a template or a plain refusal is used instead.
const db = require('./db');
const hub = require('./hub');

const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 2500;
const MAX_PENDING_COMMENTARY = 10;

// Tests replace the model call with a fake. In production it goes to Groq.
let modelClient = null;
function setModelClient(fn) {
  modelClient = fn;
}

function llmEnabled() {
  return modelClient !== null || Boolean(process.env.GROQ_API_KEY);
}

async function groqChat(system, user, maxTokens) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq returned ${res.status}`);
  const data = await res.json();
  return data.choices[0].message.content.trim();
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('LLM timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function askModel(system, user, maxTokens) {
  const call = modelClient ? modelClient(system, user, maxTokens) : groqChat(system, user, maxTokens);
  return withTimeout(call, TIMEOUT_MS);
}

// True when every number in `text` also appears in `facts`. This is how we stop invented statistics.
function onlyKnownNumbers(text, facts) {
  const allowed = new Set(facts.match(/\d+(\.\d+)?/g) || []);
  return (text.match(/\d+(\.\d+)?/g) || []).every((n) => allowed.has(n));
}

// ---- Commentary --------------------------------------------------------------

function describe(ball) {
  if (ball.wicket_kind) return `wicket, ${ball.dismissed} out ${ball.wicket_kind}`;
  if (ball.extra_type === 'wide') return 'wide';
  if (ball.extra_type === 'noball') return `no ball, ${ball.runs_off_bat} off the bat`;
  if (ball.extra_type === 'bye' || ball.extra_type === 'legbye') {
    const word = ball.extra_type === 'legbye' ? 'leg bye' : 'bye';
    return `${ball.extra_runs} ${word}${ball.extra_runs === 1 ? '' : 's'}`;
  }
  if (ball.runs_off_bat === 0) return 'dot ball';
  if (ball.runs_off_bat === 4) return 'four';
  if (ball.runs_off_bat === 6) return 'six';
  return `${ball.runs_off_bat} ${ball.runs_off_bat === 1 ? 'run' : 'runs'}`;
}

function templateCommentary(ball) {
  return `Over ${ball.over + 1}: ${ball.bowler} to ${ball.batter}, ${describe(ball)}.`;
}

const COMMENTARY_SYSTEM = 'You write one line of live cricket commentary for a fan app. '
  + 'Use only the facts you are given. Do not add statistics, names or events that are not in the facts. '
  + 'One sentence, under 25 words, no quotation marks.';

async function llmCommentary(ball) {
  const facts = JSON.stringify({
    over: ball.over + 1,
    bowler: ball.bowler,
    batter: ball.batter,
    outcome: describe(ball),
  });
  const line = (await askModel(COMMENTARY_SYSTEM, facts, 60)).split('\n')[0]
    .replace(/^["']|["']$/g, '')
    .trim();
  if (line.length < 5 || line.length > 240 || !onlyKnownNumbers(line, facts)) {
    throw new Error('LLM commentary failed the number check');
  }
  return line;
}

function saveCommentary(ball, text, source) {
  db.prepare('INSERT OR REPLACE INTO commentary (seq, text, source) VALUES (?, ?, ?)')
    .run(ball.seq, text, source);
  hub.broadcastToMatch(ball.match_id, { type: 'commentary', seq: ball.seq, text, source });
}

async function produceCommentary(ball) {
  if (llmEnabled()) {
    try {
      saveCommentary(ball, await llmCommentary(ball), 'llm');
      return;
    } catch (err) {
      console.warn('Commentary fell back to template:', err.message);
    }
  }
  saveCommentary(ball, templateCommentary(ball), 'template');
}

// Commentary never holds up the live feed. The ball is already stored and broadcast by the time this runs.
// Lines are produced one at a time so they stay in order. If the queue backs up, the template is used at once.
let pending = 0;
let chain = Promise.resolve();

function queueCommentary(ball) {
  if (pending >= MAX_PENDING_COMMENTARY) {
    saveCommentary(ball, templateCommentary(ball), 'template');
    return;
  }
  pending += 1;
  chain = chain
    .then(() => produceCommentary(ball))
    .catch((err) => console.error('Commentary failed:', err))
    .finally(() => { pending -= 1; });
}

// ---- Moderation --------------------------------------------------------------

const BLOCKED_TERMS = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'slut', 'whore'];
// Matches word stems, so "fucking" and "shitty" are caught as well as the plain words.
const BLOCKED_RE = new RegExp(`\\b(${BLOCKED_TERMS.map((t) => `${t}\\w*`).join('|')})\\b`, 'i');

const MODERATION_SYSTEM = 'You moderate a live cricket fan chat. Reply with exactly one word: ALLOW or BLOCK. '
  + 'BLOCK if the message is abusive, hateful, sexual, threatening or harassing. Otherwise ALLOW.';

// Returns { allowed: true | false | null }. null means the check could not run, and the caller must not post.
async function moderate(text) {
  if (BLOCKED_RE.test(text)) return { allowed: false, reason: 'Message contains abusive language' };
  if (!llmEnabled()) return { allowed: true, checked: 'keywords' };

  try {
    const verdict = await askModel(MODERATION_SYSTEM, text, 3);
    if (/^ALLOW\b/i.test(verdict)) return { allowed: true, checked: 'llm' };
    if (/^BLOCK\b/i.test(verdict)) return { allowed: false, reason: 'Message breaks the fan chat rules' };
    throw new Error(`unexpected verdict: ${verdict}`);
  } catch (err) {
    // Fail closed: a moderation outage must not quietly approve a message.
    console.warn('Moderation unavailable:', err.message);
    return { allowed: null, reason: 'Moderation is unavailable right now' };
  }
}

// ---- Ask the Match wording ---------------------------------------------------

const ANALYST_SYSTEM = 'You write one short analyst sentence about a cricket match, using only the facts given. '
  + 'Do not add any number that is not in the facts. One sentence, no quotation marks.';

// Returns a sentence about the facts, or null if the model is off, slow, or used a number we do not have.
async function analystLine(facts) {
  if (!llmEnabled()) return null;
  try {
    const line = (await askModel(ANALYST_SYSTEM, facts, 90)).split('\n')[0].trim();
    return line && onlyKnownNumbers(line, facts) ? line : null;
  } catch {
    return null;
  }
}

module.exports = {
  setModelClient,
  llmEnabled,
  describe,
  templateCommentary,
  queueCommentary,
  moderate,
  analystLine,
  onlyKnownNumbers,
};
