/**
 * Create or reset the Hall Admin (system administrator) account.
 * Server-side recovery only; run by whoever manages the server:
 *
 *   npm run admin:reset -- <email> <password> ["Full Name"]
 *
 * If an account with that email exists it becomes the Hall Admin and gets the new password;
 * otherwise a new Hall Admin account is created. Existing sessions for it are signed out.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function main() {
  const [emailArg, passwordArg, ...nameParts] = process.argv.slice(2);
  const email = String(emailArg || '').trim().toLowerCase();
  const password = String(passwordArg || '');
  const fullName = nameParts.join(' ').trim() || 'Hall Admin';

  if (!email.includes('@') || password.length < 8) {
    console.error('Usage: npm run admin:reset -- <email> <password (min 8 chars)> ["Full Name"]');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  const existing = await pool.query('SELECT id, role FROM users WHERE LOWER(email) = $1', [email]);

  if (existing.rows.length > 0) {
    const { id, role } = existing.rows[0];
    await pool.query(
      `UPDATE users
       SET role = 'ADMIN', password_hash = $1, token_version = COALESCE(token_version, 0) + 1,
           reset_token = NULL, reset_token_expires = NULL, reset_attempts = 0, updated_at = NOW()
       WHERE id = $2`,
      [hash, id]
    );
    console.log(`✅ Password reset for ${email}${role !== 'ADMIN' ? ` (role changed from ${role} to Hall Admin)` : ''}.`);
  } else {
    await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department)
       VALUES ($1, $2, $3, 'ADMIN', 'Campus Infrastructure & Events')`,
      [fullName, email, hash]
    );
    console.log(`✅ Hall Admin account created for ${email}.`);
  }
  await pool.end();
}

main().catch(async (err) => {
  console.error('❌ Failed:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
