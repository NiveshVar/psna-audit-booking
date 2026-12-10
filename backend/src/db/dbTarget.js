// Picks which database the backup/restore commands work on, before the pool is created.
//   default : the live database (NEON_URL in backend/.env, else DATABASE_URL)
//   --local : the local PostgreSQL database (DB_* settings)
// If this computer's network refuses to look up the database host (some mobile networks do),
// the address is looked up through public DNS (Google / Cloudflare) instead.
require('dotenv').config();
const dns = require('dns');

async function useTarget({ local = false } = {}) {
  const liveUrl = (process.env.NEON_URL || process.env.DATABASE_URL || '').trim();
  if (local || !liveUrl) {
    delete process.env.DATABASE_URL;
    const name = process.env.DB_NAME || 'auditorium_db';
    return { label: `local database "${name}" on ${process.env.DB_HOST || 'localhost'}`, kind: 'local' };
  }

  process.env.DATABASE_URL = liveUrl;
  const host = new URL(liveUrl).hostname;
  try {
    await dns.promises.lookup(host);
  } catch {
    const resolver = new dns.promises.Resolver();
    resolver.setServers(['8.8.8.8', '1.1.1.1']);
    const [ip] = await resolver.resolve4(host);
    process.env.DB_HOSTADDR = ip;
    console.log(`ℹ️  This network blocks the database address, so it was looked up through public DNS (${ip}).`);
  }
  return { label: `live database (${host.split('.')[0]})`, kind: 'live' };
}

module.exports = { useTarget };
