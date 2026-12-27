import { useEffect, useState } from 'react';
import { api } from './api.js';
import { MATCH_ID } from './useLiveMatch.js';

// Standings for the match. Reloads when the over changes, and every ten seconds.
export function useLeaderboard(refreshKey) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () =>
      api
        .leaderboard(MATCH_ID)
        .then((data) => {
          if (!active) return;
          setRows(data.leaderboard);
          setError(null);
          setLoaded(true);
        })
        .catch((err) => {
          if (active) setError(err.message);
        });
    load();
    const timer = setInterval(load, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshKey]);

  return { rows, error, loaded };
}
