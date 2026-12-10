// Connection settings shared by the app pool and the db scripts.
// Hosted databases (Neon, Render, Supabase) give one DATABASE_URL and need SSL;
// local development keeps using the separate DB_* variables.
require('dotenv').config();

function isLocalHost(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

function getConnectionConfig(overrides = {}) {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) {
    const wantSsl = String(process.env.DB_SSL || '').toLowerCase() !== 'false' && !isLocalHost(url);
    const hostAddr = (process.env.DB_HOSTADDR || '').trim();
    if (hostAddr) {
      // Connect to a known IP address but still verify the certificate for the real host name
      // (used by the backup/restore commands on networks whose DNS refuses the database host)
      const u = new URL(url);
      return {
        host: hostAddr,
        port: parseInt(u.port || '5432', 10),
        user: decodeURIComponent(u.username),
        password: decodeURIComponent(u.password),
        database: decodeURIComponent(u.pathname.replace(/^\//, '')),
        ssl: wantSsl ? { rejectUnauthorized: true, servername: u.hostname } : false,
        ...overrides,
      };
    }
    return {
      connectionString: url,
      ssl: wantSsl ? { rejectUnauthorized: true } : false,
      ...overrides,
    };
  }
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'auditorium_db',
    ...overrides,
  };
}

module.exports = { getConnectionConfig, usesDatabaseUrl: () => Boolean((process.env.DATABASE_URL || '').trim()) };
