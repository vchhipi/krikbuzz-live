// Fan chat storage and the per-user rate limit. Moderation is checked by the route before saving.
const db = require('./db');
const { createLimiter } = require('./limits');

const MAX_LENGTH = 280;
const limiter = createLimiter(5, 10000);

const insert = db.prepare('INSERT INTO chat_messages (match_id, user_id, text) VALUES (?, ?, ?)');
const byId = db.prepare(`
  SELECT c.id, c.text, c.created_at, u.id AS user_id, u.name
  FROM chat_messages c JOIN users u ON u.id = c.user_id
  WHERE c.id = ?
`);
const recent = db.prepare(`
  SELECT c.id, c.text, c.created_at, u.id AS user_id, u.name
  FROM chat_messages c JOIN users u ON u.id = c.user_id
  WHERE c.match_id = ?
  ORDER BY c.id DESC
  LIMIT ?
`);

// Counts every attempt, including ones that later fail moderation, so the check itself can't be spammed.
function checkRate(userId) {
  return limiter(String(userId));
}

function save(matchId, userId, text) {
  const info = insert.run(matchId, userId, text);
  return byId.get(info.lastInsertRowid);
}

function latest(matchId, limit = 50) {
  return recent.all(matchId, limit).reverse();
}

module.exports = { MAX_LENGTH, checkRate, save, latest };
