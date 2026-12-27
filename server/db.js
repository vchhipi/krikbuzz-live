const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// DB_PATH=':memory:' is used by the tests.
const dbPath = process.env.DB_PATH || './data/krikbuzz.db';

if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS matches (
    id         TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    series     TEXT NOT NULL DEFAULT '',
    venue      TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT 'live',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  -- seq is the global, never-reused delivery number. AUTOINCREMENT keeps it increasing across restarts.
  -- over is 0-based, matching the API. Illegal deliveries (wide, no-ball) keep the over they were bowled in.
  CREATE TABLE IF NOT EXISTS balls (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id     TEXT NOT NULL REFERENCES matches(id),
    innings      INTEGER NOT NULL,
    over         INTEGER NOT NULL,
    batter       TEXT NOT NULL,
    non_striker  TEXT NOT NULL,
    bowler       TEXT NOT NULL,
    batting_team TEXT NOT NULL,
    bowling_team TEXT NOT NULL,
    runs_off_bat INTEGER NOT NULL DEFAULT 0,
    extra_type   TEXT CHECK (extra_type IN ('wide', 'noball', 'bye', 'legbye')),
    extra_runs   INTEGER NOT NULL DEFAULT 0,
    is_legal     INTEGER NOT NULL,
    wicket_kind  TEXT,
    dismissed    TEXT,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq);
  CREATE INDEX IF NOT EXISTS idx_balls_match_innings ON balls (match_id, innings, seq);
  CREATE INDEX IF NOT EXISTS idx_balls_over ON balls (match_id, innings, over);

  -- One prediction per fan per over. points stays NULL until the over is scored.
  CREATE TABLE IF NOT EXISTS predictions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id   TEXT NOT NULL REFERENCES matches(id),
    user_id    INTEGER NOT NULL REFERENCES users(id),
    innings    INTEGER NOT NULL,
    over       INTEGER NOT NULL,
    bucket     TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
    points     INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (match_id, user_id, innings, over)
  );
  CREATE INDEX IF NOT EXISTS idx_predictions_over ON predictions (match_id, innings, over);
  CREATE INDEX IF NOT EXISTS idx_predictions_user ON predictions (match_id, user_id);

  -- The primary key is what stops an over from being scored twice, even after a restart.
  CREATE TABLE IF NOT EXISTS scored_overs (
    match_id  TEXT NOT NULL,
    innings   INTEGER NOT NULL,
    over      INTEGER NOT NULL,
    runs      INTEGER NOT NULL,
    scored_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (match_id, innings, over)
  );

  CREATE TABLE IF NOT EXISTS chat_messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    match_id   TEXT NOT NULL REFERENCES matches(id),
    user_id    INTEGER NOT NULL REFERENCES users(id),
    text       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_chat_match ON chat_messages (match_id, id);

  -- One line per delivery. source says whether the LLM wrote it or the fallback template did.
  CREATE TABLE IF NOT EXISTS commentary (
    seq    INTEGER PRIMARY KEY REFERENCES balls(seq),
    text   TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('llm', 'template'))
  );
`);

module.exports = db;
