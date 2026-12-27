// WebSocket hub: replays missed deliveries to a reconnecting fan, then streams live ones.
const { WebSocketServer, WebSocket } = require('ws');
const balls = require('./balls');

// matchId -> Set of { socket, lastSent }
const rooms = new Map();

function ballText(ball) {
  return JSON.stringify({ type: 'ball', ...ball });
}

function scoreText(matchId) {
  return JSON.stringify({ type: 'scoreboard', matchId, score: balls.scoreboard(matchId) });
}

function attach(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const params = new URL(req.url, 'http://localhost').searchParams;
    const matchId = params.get('matchId') || '';
    const since = Number(params.get('since') || 0);

    if (!balls.matchExists(matchId) || !Number.isInteger(since) || since < 0) {
      socket.close(1008, 'Unknown match or invalid since');
      return;
    }
    join(matchId, socket, since);
  });

  return wss;
}

function join(matchId, socket, since) {
  // Replay and join happen in one synchronous block. better-sqlite3 is synchronous and the
  // simulator writes on this same thread, so no ball can be stored or broadcast in between.
  const missed = balls.ballsAfter(matchId, since);
  const newest = balls.lastBall(matchId);
  // A client that claims a seq ahead of the server must still get live balls, so cap it at what exists.
  const client = { socket, lastSent: Math.min(since, newest ? newest.seq : 0) };

  for (const ball of missed) {
    socket.send(ballText(ball));
    client.lastSent = ball.seq;
  }
  socket.send(scoreText(matchId));

  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  rooms.get(matchId).add(client);

  socket.on('close', () => {
    rooms.get(matchId)?.delete(client);
  });
}

// Called by the simulator right after a delivery is stored.
function broadcastBall(ball) {
  const clients = rooms.get(ball.match_id);
  if (!clients || clients.size === 0) return;

  // Serialise once and send the same string to everyone.
  const text = ballText(ball);
  const score = scoreText(ball.match_id);

  for (const client of clients) {
    if (ball.seq <= client.lastSent) continue;
    if (client.socket.readyState !== WebSocket.OPEN) continue;
    client.socket.send(text);
    client.socket.send(score);
    client.lastSent = ball.seq;
  }
}

// Sends any JSON message (chat, commentary) to everyone watching a match.
function broadcastToMatch(matchId, payload) {
  const clients = rooms.get(matchId);
  if (!clients) return;

  const text = JSON.stringify(payload);
  for (const client of clients) {
    if (client.socket.readyState === WebSocket.OPEN) client.socket.send(text);
  }
}

module.exports = { attach, broadcastBall, broadcastToMatch };
