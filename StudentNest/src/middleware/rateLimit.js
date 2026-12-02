// Small in-memory rate limiting (one server instance on Render, so no shared store needed).
//
// Client address: the student web app calls the API through Vercel's proxy, so
// every request would otherwise appear to come from a few Vercel addresses.
// Vercel passes the visitor's address in `x-vercel-forwarded-for`. Someone
// calling the API directly could fake that header to dodge the per-address
// limits, so anything security-critical (login) is also limited by account.

const SWEEP_INTERVAL_MS = 10 * 60 * 1000;

const clientAddress = (req) => {
  const forwarded = req.get('x-vercel-forwarded-for');
  return (forwarded ? forwarded.split(',')[0].trim() : req.ip) || 'unknown';
};

/** Fixed-window limiter: at most `max` requests per `windowMs` for each key. */
const createRateLimiter = ({ name, windowMs, max, message, now = () => Date.now() }) => {
  const hits = new Map();
  const sweep = setInterval(() => {
    const t = now();
    for (const [key, entry] of hits) if (entry.resetAt <= t) hits.delete(key);
  }, SWEEP_INTERVAL_MS);
  sweep.unref?.();

  const middleware = (req, res, next) => {
    const key = `${name}:${clientAddress(req)}`;
    const t = now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - t) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ message: message || 'Too many requests. Please wait a few minutes and try again.' });
    }
    next();
  };
  middleware.reset = () => hits.clear();
  return middleware;
};

/**
 * Locks an account after repeated wrong passwords, whatever address the
 * attempts come from: `max` failures within `windowMs` lock it for `lockMs`.
 */
const createLoginGuard = ({ max = 5, windowMs = 15 * 60 * 1000, lockMs = 15 * 60 * 1000, now = () => Date.now() } = {}) => {
  const failures = new Map();
  const sweep = setInterval(() => {
    const t = now();
    for (const [key, entry] of failures) if (entry.lockedUntil <= t && entry.windowEnds <= t) failures.delete(key);
  }, SWEEP_INTERVAL_MS);
  sweep.unref?.();
  const keyFor = (phone) => String(phone || '').replace(/\s+/g, '');

  return {
    /** Minutes left on a lock, or 0 if the account may try to sign in. */
    lockedMinutes(phone) {
      const entry = failures.get(keyFor(phone));
      const t = now();
      return entry && entry.lockedUntil > t ? Math.ceil((entry.lockedUntil - t) / 60000) : 0;
    },
    recordFailure(phone) {
      const key = keyFor(phone);
      const t = now();
      let entry = failures.get(key);
      if (!entry || entry.windowEnds <= t) entry = { count: 0, windowEnds: t + windowMs, lockedUntil: 0 };
      entry.count += 1;
      if (entry.count >= max) entry.lockedUntil = t + lockMs;
      failures.set(key, entry);
    },
    recordSuccess(phone) {
      failures.delete(keyFor(phone));
    },
    reset() {
      failures.clear();
    },
  };
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TRY_LATER = 'Too many attempts from your connection. Please wait a while and try again.';

// Per-address limits. Generous enough that a busy campus Wi-Fi sharing one
// address won't hit them in normal use; they stop scripted floods.
const limits = {
  login: createRateLimiter({ name: 'login', windowMs: 15 * MINUTE, max: 30, message: TRY_LATER }),
  register: createRateLimiter({ name: 'register', windowMs: HOUR, max: 10, message: TRY_LATER }),
  publicForm: createRateLimiter({ name: 'publicForm', windowMs: HOUR, max: 20, message: TRY_LATER }),
  report: createRateLimiter({ name: 'report', windowMs: HOUR, max: 10, message: TRY_LATER }),
  contactReveal: createRateLimiter({ name: 'contactReveal', windowMs: HOUR, max: 60, message: TRY_LATER }),
};

const loginGuard = createLoginGuard();

module.exports = { clientAddress, createRateLimiter, createLoginGuard, limits, loginGuard };
