const buckets = new Map();

// Periodically prune expired rate-limit entries so memory stays bounded
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}, 60 * 1000);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 15,
  prefix = 'rl',
  keyGenerator,
  message = 'Too many requests. Please wait a few minutes and try again.',
}) {
  return (req, res, next) => {
    const now = Date.now();
    const rawKey = keyGenerator ? keyGenerator(req) : getClientIp(req);
    const key = `${prefix}:${rawKey}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}

const loginLimiter = createRateLimiter({
  prefix: 'auth-login',
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => {
    const ip = getClientIp(req);
    const id = String(req.body?.email || req.body?.username || '').toLowerCase().trim() || 'anon';
    return `${ip}:${id}`;
  },
  message: 'Too many login attempts for this account. Please wait a few minutes before retrying.',
});

const forgotPasswordLimiter = createRateLimiter({
  prefix: 'auth-forgot',
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => {
    const ip = getClientIp(req);
    const id = String(req.body?.email || '').toLowerCase().trim() || 'anon';
    return `${ip}:${id}`;
  },
  message: 'Too many password reset requests. Please check your email or try again in 15 minutes.',
});

const resetPasswordLimiter = createRateLimiter({
  prefix: 'auth-reset',
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const ip = getClientIp(req);
    const id = String(req.body?.email || '').toLowerCase().trim() || 'anon';
    return `${ip}:${id}`;
  },
  message: 'Too many password reset attempts. Please request a new code after waiting.',
});

module.exports = {
  createRateLimiter,
  loginLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
};
