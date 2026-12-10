const INSECURE_SECRETS = new Set([
  'super_secret_auditorium_jwt_key_2026',
  'changeme',
  'secret',
  'jwt_secret',
  'your_jwt_secret',
  'default_secret',
]);

function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (!secret) {
    throw new Error('FATAL: JWT_SECRET environment variable is required and cannot be empty.');
  }
  const isProd = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
  if (isProd && (secret.length < 32 || INSECURE_SECRETS.has(secret.toLowerCase()))) {
    throw new Error('FATAL: JWT_SECRET is insecure for production. Configure a strong random secret (>= 32 chars).');
  }
  return secret;
}

function getAllowedCorsOrigins() {
  const raw = (process.env.CORS_ORIGINS || process.env.CORS_ORIGIN || '').trim();
  const configured = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  // The app's own public address, so the bundled frontend can call the API
  for (const own of [process.env.APP_URL, process.env.RENDER_EXTERNAL_URL]) {
    if (own && own.trim()) configured.push(own.trim().replace(/\/+$/, ''));
  }

  const isProd = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
  if (isProd) {
    return new Set(configured);
  }

  const devDefaults = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:5177',
    'http://127.0.0.1:5177',
    'http://localhost:5178',
    'http://127.0.0.1:5178',
    'http://localhost:4179',
    'http://127.0.0.1:4179',
    'http://localhost:4180',
    'http://127.0.0.1:4180',
    'http://localhost:4181',
    'http://127.0.0.1:4181',
  ];
  return new Set([...configured, ...devDefaults]);
}

function isAllowedTunnelOrigin(origin) {
  if (!origin || String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    return false;
  }
  try {
    const u = new URL(origin);
    if (
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return u.protocol === 'https:' && u.hostname.endsWith('.trycloudflare.com');
  } catch {
    return false;
  }
}

function createCorsOptions() {
  const allowedOrigins = getAllowedCorsOrigins();
  return {
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins.has(origin) || isAllowedTunnelOrigin(origin)) {
        return callback(null, true);
      }
      const err = new Error(`Origin not allowed by CORS policy: ${origin}`);
      err.status = 403;
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Lets the browser read the renewed session token sent by verifyToken
    exposedHeaders: ['X-Refreshed-Token'],
  };
}

function assertSecurityConfig() {
  const secret = getJwtSecret();
  const isProd = String(process.env.NODE_ENV || '').toLowerCase() === 'production';
  if (!isProd && (secret.length < 32 || INSECURE_SECRETS.has(secret.toLowerCase()))) {
    console.warn('⚠️ [Security Notice] JWT_SECRET uses a short/development secret. Replace before production deployment.');
  }
  if (isProd && getAllowedCorsOrigins().size === 0) {
    console.warn('⚠️ [Security Notice] CORS_ORIGINS is empty in production; all cross-origin browser requests will be rejected.');
  }
}

module.exports = {
  getJwtSecret,
  getAllowedCorsOrigins,
  createCorsOptions,
  assertSecurityConfig,
};
