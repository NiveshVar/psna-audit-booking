const crypto = require('crypto');
const zlib = require('zlib');
const pool = require('../config/db');
const { writeBackup, recordBackup, getBackupStatus, fileStamp } = require('../services/backupService');

// One-time download tickets: the browser downloads the file through a plain link (so large
// backups stream straight to disk), and a link cannot carry the sign-in header.
const TICKET_TTL_MS = 2 * 60 * 1000;
const tickets = new Map();

function pruneTickets() {
  const now = Date.now();
  for (const [key, t] of tickets) if (t.expiresAt <= now) tickets.delete(key);
}

const ROLE_LABEL = { DEAN: 'Dean', ADMIN: 'Hall Admin' };

const getStatus = async (req, res) => {
  try {
    return res.json({ success: true, data: await getBackupStatus(pool) });
  } catch (err) {
    console.error('Backup status error:', err);
    return res.status(500).json({ success: false, message: 'Could not read the backup status.' });
  }
};

const createTicket = (req, res) => {
  pruneTickets();
  const ticket = crypto.randomBytes(32).toString('hex');
  tickets.set(ticket, {
    expiresAt: Date.now() + TICKET_TTL_MS,
    user: { id: req.user.userId, name: req.user.full_name, role: req.user.role },
  });
  return res.json({ success: true, data: { ticket, expiresInSeconds: TICKET_TTL_MS / 1000 } });
};

const downloadBackup = async (req, res) => {
  pruneTickets();
  const key = String(req.query.ticket || '');
  const entry = tickets.get(key);
  tickets.delete(key); // single use
  if (!entry || entry.expiresAt <= Date.now()) {
    return res
      .status(403)
      .type('text/plain')
      .send('This backup link has expired. Go back to the app and press "Download backup" again.');
  }

  const stamp = fileStamp();
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Disposition', `attachment; filename="psna-auditorium-backup_${stamp}.json.gz"`);
  res.setHeader('Cache-Control', 'no-store');

  const gzip = zlib.createGzip({ level: 6 });
  let bytes = 0;
  gzip.on('data', (chunk) => {
    bytes += chunk.length;
  });
  gzip.pipe(res);

  let aborted = false;
  req.on('close', () => {
    if (!res.writableFinished) aborted = true;
  });

  try {
    const counts = await writeBackup(pool, gzip, {
      createdBy: `${entry.user.name} (${ROLE_LABEL[entry.user.role] || entry.user.role})`,
      source: 'app',
    });
    await new Promise((resolve, reject) => {
      gzip.end(resolve);
      gzip.on('error', reject);
    });
    if (!aborted) {
      await recordBackup(pool, {
        userId: entry.user.id,
        name: entry.user.name,
        role: entry.user.role,
        source: 'app',
        sizeBytes: bytes,
        counts,
      });
    }
  } catch (err) {
    console.error('Backup download error:', err);
    // Cut the connection so the browser reports a failed download instead of saving a partial file
    gzip.unpipe(res);
    res.destroy(err);
  }
};

module.exports = { getStatus, createTicket, downloadBackup };
