const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function cleanupHallAdmins() {
  try {
    console.log('--- Cleaning up Hall Admin accounts in PostgreSQL ---');

    // 1. Fetch all ADMIN users
    const adminsRes = await pool.query("SELECT id, full_name, email, role FROM users WHERE role = 'ADMIN' ORDER BY id ASC");
    console.log(`Found ${adminsRes.rows.length} ADMIN accounts in users table.`);

    let primaryAdminId = null;

    if (adminsRes.rows.length > 0) {
      // Find if id 8 exists, or pick the first one
      const existingId8 = adminsRes.rows.find((u) => u.id === 8);
      primaryAdminId = existingId8 ? existingId8.id : adminsRes.rows[0].id;

      // Update the primary ADMIN account with standard details and hashed password
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('admin123', salt);

      // We can use a clean name & email or preserve if already set
      const primaryAdmin = adminsRes.rows.find((u) => u.id === primaryAdminId);
      const adminName = (primaryAdmin.full_name && primaryAdmin.full_name !== 'Staff Member') ? primaryAdmin.full_name : 'Prof. P. Selvaraj';
      const adminEmail = primaryAdmin.email || 'admin@college.edu';

      await pool.query(
        `UPDATE users 
         SET full_name = $1, email = $2, password_hash = $3, role = 'ADMIN', department = 'Campus Infrastructure & Events', phone_number = '9894033445'
         WHERE id = $4`,
        [adminName, adminEmail, passwordHash, primaryAdminId]
      );

      console.log(`Primary Hall Admin set to ID ${primaryAdminId} (${adminName} <${adminEmail}>).`);

      // Re-point any foreign keys pointing to duplicate admins to primaryAdminId
      const otherAdminIds = adminsRes.rows.filter((u) => u.id !== primaryAdminId).map((u) => u.id);

      if (otherAdminIds.length > 0) {
        await pool.query('UPDATE bookings SET admin_id = $1 WHERE admin_id = ANY($2)', [primaryAdminId, otherAdminIds]);
        await pool.query('UPDATE booking_history SET action_by = $1 WHERE action_by = ANY($2)', [primaryAdminId, otherAdminIds]);
        await pool.query('UPDATE booking_arrangements SET checked_by = $1 WHERE checked_by = ANY($2)', [primaryAdminId, otherAdminIds]);

        // Remove duplicate admin accounts
        await pool.query('DELETE FROM users WHERE id = ANY($1)', [otherAdminIds]);
        console.log(`Deleted ${otherAdminIds.length} duplicate ADMIN accounts: ${otherAdminIds.join(', ')}.`);
      }
    } else {
      // Create single default Hall Admin if none exists
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash('admin123', salt);
      const newAdmin = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
         VALUES ($1, $2, $3, 'ADMIN', 'Campus Infrastructure & Events', '9894033445')
         RETURNING id, full_name, email`,
        ['Prof. P. Selvaraj', 'admin@college.edu', passwordHash]
      );
      primaryAdminId = newAdmin.rows[0].id;
      console.log(`Created new single Hall Admin ID ${primaryAdminId}.`);
    }

    // Verify all 3 auditoriums exist and are intact
    const audRes = await pool.query('SELECT id, name, location, capacity FROM auditoriums ORDER BY id ASC');
    console.log(`Auditoriums verified (${audRes.rows.length} auditoriums):`, audRes.rows.map(a => a.name).join(', '));

    // Verify final ADMIN count in users
    const finalAdmins = await pool.query("SELECT id, full_name, email, role, department FROM users WHERE role = 'ADMIN'");
    console.log('✅ Final PostgreSQL Hall Admin count:', finalAdmins.rows.length);
    console.log('Final Hall Admin:', finalAdmins.rows);

    return true;
  } catch (error) {
    console.error('cleanupHallAdmins error:', error);
    throw error;
  }
}

if (require.main === module) {
  cleanupHallAdmins()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = cleanupHallAdmins;
