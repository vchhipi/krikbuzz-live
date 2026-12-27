const express = require('express');
const balls = require('./balls');
const simulator = require('./simulator');
const predictions = require('./predictions');
const chat = require('./chat');
const ai = require('./ai');
const ask = require('./ask');
const hub = require('./hub');
const innings = require('./innings');
const { requireAuth, optionalAuth, requireRole } = require('./auth');
const { createLimiter } = require('./limits');
const db = require('./db');

const router = express.Router();
const askLimiter = createLimiter(10, 60000);

// since must be a whole number, 0 or more. Missing means 0. Anything else returns null.
function parseSince(value) {
  if (value === undefined) return 0;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function requireMatch(req, res, next) {
  if (!balls.matchExists(req.params.id)) return res.status(404).json({ error: 'Match not found' });
  next();
}

router.get('/', (req, res) => {
  const matches = db.prepare(`
    SELECT m.id, m.title, m.series, m.venue, m.status, COALESCE(MAX(b.seq), 0) AS latest_seq
    FROM matches m
    LEFT JOIN balls b ON b.match_id = m.id
    GROUP BY m.id
    ORDER BY m.created_at, m.id
  `).all();
  res.json({ matches });
});

// Everything the match page needs before the WebSocket takes over.
router.get('/:id', requireMatch, (req, res) => {
  const meta = balls.matchMeta(req.params.id);
  res.json({
    match: {
      ...meta,
      teams: innings.TEAMS.map((t) => ({ name: t.name, code: t.code })),
      latestSeq: balls.latestSeq(req.params.id),
    },
    scoreboard: balls.scoreboard(req.params.id),
  });
});

router.get('/:id/balls', requireMatch, (req, res) => {
  const since = parseSince(req.query.since);
  if (since === null) {
    return res.status(400).json({ error: 'since must be a whole number of 0 or more' });
  }
  res.json({ balls: balls.ballsAfter(req.params.id, since) });
});

router.get('/:id/scoreboard', requireMatch, (req, res) => {
  res.json({ scoreboard: balls.scoreboard(req.params.id), latestSeq: balls.latestSeq(req.params.id) });
});

// Admin only: pause, resume, or force one delivery now.
router.post('/:id/simulate', requireAuth, requireRole('admin'), (req, res) => {
  if (req.params.id !== simulator.MATCH_ID) {
    return res.status(404).json({ error: 'Match not found' });
  }

  const action = req.body?.action;
  if (action === 'pause') {
    simulator.pause();
  } else if (action === 'resume') {
    simulator.resume();
  } else if (action === 'next') {
    const ball = simulator.tick();
    return res.json({ ...simulator.status(), ball });
  } else {
    return res.status(400).json({ error: 'action must be pause, resume or next' });
  }

  res.json(simulator.status());
});

router.get('/:id/predictions/current', requireMatch, optionalAuth, (req, res) => {
  res.json(predictions.currentFor(req.params.id, req.user?.id));
});

router.post('/:id/predictions', requireMatch, requireAuth, (req, res) => {
  const { innings: inningsNo, over, bucket } = req.body || {};
  if (!Number.isInteger(inningsNo) || inningsNo < 1) {
    return res.status(400).json({ error: 'innings must be a whole number from 1' });
  }
  if (!Number.isInteger(over) || over < 0) {
    return res.status(400).json({ error: 'over must be a whole number from 0' });
  }
  if (!predictions.BUCKETS.includes(bucket)) {
    return res.status(400).json({ error: 'bucket must be 0-5, 6-10 or 11+' });
  }

  const result = predictions.place(req.params.id, req.user.id, inningsNo, over, bucket);
  if (result.error) return res.status(result.status).json({ error: result.error });
  res.status(201).json({ prediction: result.prediction });
});

router.get('/:id/leaderboard', requireMatch, (req, res) => {
  res.json({ leaderboard: predictions.leaderboard(req.params.id) });
});

router.get('/:id/chat', requireMatch, (req, res) => {
  res.json({ messages: chat.latest(req.params.id) });
});

router.post('/:id/chat', requireMatch, requireAuth, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'Message cannot be empty' });
  if (text.length > chat.MAX_LENGTH) {
    return res.status(400).json({ error: `Message must be ${chat.MAX_LENGTH} characters or fewer` });
  }

  const rate = chat.checkRate(req.user.id);
  if (!rate.ok) {
    res.set('Retry-After', String(rate.retryAfter));
    return res.status(429).json({ error: `Slow down: you can send 5 messages every 10 seconds`, retryAfter: rate.retryAfter });
  }

  const verdict = await ai.moderate(text);
  if (verdict.allowed === null) {
    return res.status(503).json({ error: verdict.reason });
  }
  if (!verdict.allowed) {
    return res.status(422).json({ error: 'Message blocked', reason: verdict.reason });
  }

  const message = chat.save(req.params.id, req.user.id, text);
  hub.broadcastToMatch(req.params.id, { type: 'chat', message });
  res.status(201).json({ message });
});

router.post('/:id/ask', requireMatch, async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 200) {
    return res.status(400).json({ error: 'question must be 1 to 200 characters' });
  }

  const limit = askLimiter(req.ip);
  if (!limit.ok) {
    res.set('Retry-After', String(limit.retryAfter));
    return res.status(429).json({ error: 'Too many questions, try again shortly', retryAfter: limit.retryAfter });
  }

  const result = ask.answer(req.params.id, question);
  const analysis = result.grounded && result.facts ? await ai.analystLine(result.facts) : null;
  res.json({ answer: result.answer, analysis, grounded: result.grounded });
});

module.exports = router;
