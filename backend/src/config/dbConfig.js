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
