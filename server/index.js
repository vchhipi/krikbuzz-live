require('dotenv').config();

const http = require('http');
const { createApp } = require('./app');
const { seedAdmin } = require('./auth');
const hub = require('./hub');
const simulator = require('./simulator');

const port = Number(process.env.PORT) || 3000;

seedAdmin();
simulator.ensureDemoMatch();

const server = http.createServer(createApp());
hub.attach(server);

// The demo match runs from startup, whether or not anyone has the page open.
simulator.start();

server.listen(port, () => {
  console.log(`Krikbuzz Live listening on http://localhost:${port}`);
});
