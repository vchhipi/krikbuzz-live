import { useEffect, useState } from 'react';
import { api } from './api.js';

export const MATCH_ID = 'demo';
const REPLAY_WINDOW = 60; // deliveries requested on first connect
const MAX_BALLS = 120; // deliveries kept in memory
const MAX_MESSAGES = 100;
const MAX_BACKOFF_MS = 10000;

function socketUrl(cursor) {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?matchId=${MATCH_ID}&since=${cursor}`;
}

// Keeps the match on screen: loads it, then follows the WebSocket.
// On a dropped connection it reconnects with the last seq it saw, so the server replays exactly the missed deliveries.
export function useLiveMatch() {
  const [match, setMatch] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [messages, setMessages] = useState([]);
  const [phase, setPhase] = useState('loading'); // loading | ready | error
  const [connection, setConnection] = useState('connecting'); // connecting | live | reconnecting | offline
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let socket = null;
    let timer = null;
    let retries = 0;
    let cursor = 0;

    function addBall(ball) {
      cursor = Math.max(cursor, ball.seq);
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [...prev, ball].sort((a, b) => a.seq - b.seq).slice(-MAX_BALLS);
      });
    }

    function handle(msg) {
      if (msg.type === 'ball') {
        const { type, ...ball } = msg;
        addBall(ball);
        setLastUpdate(Date.now());
      } else if (msg.type === 'scoreboard') {
        if (msg.score) setScoreboard(msg.score);
        setLastUpdate(Date.now());
      } else if (msg.type === 'commentary') {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === msg.seq ? { ...b, commentary: msg.text, commentary_source: msg.source } : b,
          ),
        );
      } else if (msg.type === 'chat') {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.message.id)) return prev;
          return [...prev, msg.message].slice(-MAX_MESSAGES);
        });
      }
    }

    function connect() {
      socket = new WebSocket(socketUrl(cursor));

      socket.onopen = () => {
        retries = 0;
        setConnection('live');
      };

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        handle(msg);
      };

      socket.onclose = (event) => {
        if (cancelled) return;
        // 1008 means the server refused the match or the cursor, so retrying would not help.
        if (event.code === 1008) {
          setConnection('offline');
          return;
        }
        setConnection('reconnecting');
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** retries);
        retries += 1;
        timer = setTimeout(connect, delay);
      };
    }

    async function load() {
      setPhase('loading');
      setError(null);
      try {
        const [data, history] = await Promise.all([api.match(MATCH_ID), api.chat(MATCH_ID)]);
        if (cancelled) return;
        setMatch(data.match);
        setScoreboard(data.scoreboard);
        setMessages(history.messages);
        cursor = Math.max(0, data.match.latestSeq - REPLAY_WINDOW);
        setPhase('ready');
        connect();
      } catch (err) {
        if (cancelled) return;
        setError(err.message);
        setPhase('error');
      }
    }

    load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (socket) socket.close();
    };
  }, [attempt]);

  return {
    match,
    scoreboard,
    balls,
    messages,
    phase,
    connection,
    error,
    lastUpdate,
    retry: () => setAttempt((n) => n + 1),
    // Adds a message the server has just accepted. The socket's copy is ignored if it arrives too.
    pushMessage: (message) =>
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message].slice(-MAX_MESSAGES))),
  };
}
