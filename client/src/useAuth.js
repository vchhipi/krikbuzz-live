import { useEffect, useState } from 'react';
import { api, tokenStore } from './api.js';

// Signed-in user, restored from the saved token. The role shown here only controls what the UI displays;
// the server checks the role again on every admin action.
export function useAuth() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(() => !tokenStore.get());

  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    let active = true;
    api
      .me()
      .then((data) => active && setUser(data.user))
      .catch(() => tokenStore.clear())
      .finally(() => active && setReady(true));
    return () => {
      active = false;
    };
  }, []);

  function start(data) {
    tokenStore.set(data.token);
    setUser(data.user);
  }

  return {
    user,
    ready,
    signIn: async (email, password) => start(await api.login({ email, password })),
    signUp: async (name, email, password) => start(await api.signup({ name, email, password })),
    signOut: () => {
      tokenStore.clear();
      setUser(null);
    },
  };
}
