/**
 * Save a full backup of the database to backend/backups/.
 *
 *   npm run db:backup             live database (NEON_URL in backend/.env)
 *   npm run db:backup -- --local  local database
 *
 * The file holds everything (logins, bookings, letters, posters, hall photos, reports) from the
 * start up to now. It contains personal data: keep it somewhere safe and never commit it.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { useTarget } = require('./dbTarget');

async function main() {
  const local = process.argv.includes('--local');
  const target = await useTarget({ local });
  const pool = require('../config/db');
  const { writeBackup, recordBackup, fileStamp } = require('../services/backupService');

  const dir = path.join(__dirname, '..', '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = fileStamp();
  const file = path.join(dir, `psna-auditorium-backup_${target.kind}_${stamp}.json.gz`);

  console.log(`Backing up the ${target.label} …`);
  const gzip = zlib.createGzip({ level: 6 });
  const out = fs.createWriteStream(file);
  gzip.pipe(out);
  const written = new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
  });

  try {
    const counts = await writeBackup(pool, gzip, { createdBy: 'Command line', source: 'command' });
    gzip.end();
    await written;
    const size = fs.statSync(file).size;
    await recordBackup(pool, { name: 'Command line', source: 'command', sizeBytes: size, counts }).catch(() => {});
    console.log(`✅ Backup saved: ${file}`);
    console.log(`   Size: ${(size / 1048576).toFixed(2)} MB`);
    console.log(`   Rows: ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', ')}`);
    console.log('   It contains personal data: keep it somewhere safe.');
  } catch (err) {
    gzip.destroy();
    out.destroy();
    fs.rmSync(file, { force: true });
    throw err;
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('❌ Backup failed:', err.message);
  process.exit(1);
});
