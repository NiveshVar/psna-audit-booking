/**
 * Put a backup back into a database. This REPLACES ALL DATA in that database.
 *
 *   npm run db:restore -- <backup file>            into the live database (NEON_URL in backend/.env)
 *   npm run db:restore -- <backup file> --local    into the local database
 *
 * Works with files from the "Download backup" button and from `npm run db:backup`.
 * It asks you to type RESTORE first (add --yes to skip the question).
 * Everything runs in one transaction: if the file is damaged or incomplete, nothing is changed.
 */
const fs = require('fs');
const zlib = require('zlib');
const readline = require('readline');
const { useTarget } = require('./dbTarget');

function openLines(file) {
  const input = fs.createReadStream(file).pipe(zlib.createGunzip());
  return readline.createInterface({ input, crlfDelay: Infinity });
}

async function readHeader(file) {
  const raw = fs.createReadStream(file);
  const input = raw.pipe(zlib.createGunzip());
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of rl) return JSON.parse(line);
  } finally {
    rl.close();
    input.destroy();
    raw.destroy();
  }
  return null;
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => rl.question(question, resolve));
  rl.close();
  return answer.trim();
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  if (!file || !fs.existsSync(file)) {
    console.error('Usage: npm run db:restore -- <backup file> [--local] [--yes]');
    process.exit(1);
  }

  let header;
  try {
    header = await readHeader(file);
  } catch {
    header = null;
  }
  if (!header || header.format !== 'psna-auditorium-backup') {
    console.error('❌ This file is not a PSNA auditorium backup.');
    process.exit(1);
  }

  const target = await useTarget({ local: args.includes('--local') });
  const pool = require('../config/db');
  try {
    const { restoreBackup } = require('../services/backupService');
    const autoMigrate = require('./autoMigrate');

    console.log(`Backup taken: ${new Date(header.created_at).toLocaleString()}${header.created_by ? ` by ${header.created_by}` : ''}`);
    console.log(`Restore into: ${target.label}`);
    const now = await pool
      .query("SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM bookings) AS bookings")
      .then((r) => r.rows[0])
      .catch(() => null);
    if (now) console.log(`It currently has ${now.users} logins and ${now.bookings} bookings. These will be REPLACED.`);

    if (!args.includes('--yes')) {
      const answer = await ask('Type RESTORE to replace all data, or anything else to stop: ');
      if (answer !== 'RESTORE') {
        console.log('Stopped. Nothing was changed.');
        return;
      }
    }

    // Make sure all tables exist (for a brand-new, empty database)
    await autoMigrate();
    console.log('Restoring …');
    const result = await restoreBackup(pool, openLines(file));
    console.log('✅ Restore complete.');
    console.log(`   Rows: ${Object.entries(result.counts).map(([t, n]) => `${t} ${n}`).join(', ')}`);
    if (result.skippedColumns.length) {
      console.log(`   Not used (no longer in this app version): ${result.skippedColumns.join(', ')}`);
    }
    console.log('   Everyone keeps the password they had when the backup was taken.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('❌ Restore failed, nothing was changed:', err.message);
  process.exit(1);
});
