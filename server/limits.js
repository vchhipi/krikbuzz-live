// Sliding-window rate limiter kept in memory. Good enough for one server instance.
// Each key (a user id or an IP) gets at most `max` hits in any `windowMs` span.
function createLimiter(max, windowMs) {
  const hits = new Map();

  return function check(key, now = Date.now()) {
    const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return { ok: false, retryAfter: Math.ceil((recent[0] + windowMs - now) / 1000) };
    }
    recent.push(now);
    hits.set(key, recent);
    return { ok: true, retryAfter: 0 };
  };
}

module.exports = { createLimiter };
