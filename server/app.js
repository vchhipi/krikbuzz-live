const path = require('path');
const express = require('express');
const auth = require('./auth');
const matches = require('./matches');

const clientDist = path.join(__dirname, '..', 'client', 'dist');

// Builds the express app without starting a server, so tests can call it directly.
function createApp() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', auth.router);
  app.use('/api/matches', matches);

  // The built frontend, when it exists. In development Vite serves the UI instead.
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'), (err) => err && next());
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Last resort: a bad JSON body or an unexpected crash should not leak a stack trace.
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Body must be valid JSON' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}

module.exports = { createApp };
