const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const router = express.Router();

function jwtSecret() {
  // Fallback is only for local runs. Set JWT_SECRET in .env for anything shared.
  return process.env.JWT_SECRET || 'local-dev-secret';
}

function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret(), { expiresIn: '7d' });
}

function createUser({ email, password, name, role = 'fan' }) {
  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(email, name, hash, role);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

// Creates the admin from .env on startup if it does not exist yet.
function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return;

  createUser({
    email,
    password,
    name: process.env.ADMIN_NAME || 'Admin',
    role: 'admin',
  });
}

function validSignup(body) {
  const { email, password, name } = body || {};
  if (typeof email !== 'string' || !email.includes('@')) return 'A valid email is required';
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters';
  if (typeof name !== 'string' || !name.trim()) return 'Name is required';
  return null;
}

router.post('/signup', (req, res) => {
  const problem = validSignup(req.body);
  if (problem) return res.status(400).json({ error: problem });

  const email = req.body.email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(409).json({ error: 'Email already registered' });

  const user = createUser({
    email,
    password: req.body.password,
    name: req.body.name.trim(),
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const row = typeof email === 'string'
    ? db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase())
    : null;

  // Same message for a wrong email and a wrong password, so we don't leak which accounts exist.
  if (!row || typeof password !== 'string' || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  res.json({ token: signToken(row), user: publicUser(row) });
});

// Reads "Authorization: Bearer <token>" and puts the user on req.user.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login required' });

  try {
    const payload = jwt.verify(token, jwtSecret());
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!row) return res.status(401).json({ error: 'Login required' });
    req.user = publicUser(row);
    next();
  } catch {
    res.status(401).json({ error: 'Login required' });
  }
}

// Same as requireAuth, but a missing or bad token just means "not signed in".
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  try {
    const payload = jwt.verify(header.slice(7), jwtSecret());
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (row) req.user = publicUser(row);
  } catch {
    // Ignore: the request is handled as anonymous.
  }
  next();
}

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Role check always uses the role from the database, not from the token.
function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Login required' });
    if (req.user.role !== role) return res.status(403).json({ error: 'Not allowed' });
    next();
  };
}

module.exports = { router, requireAuth, optionalAuth, requireRole, seedAdmin, publicUser };
