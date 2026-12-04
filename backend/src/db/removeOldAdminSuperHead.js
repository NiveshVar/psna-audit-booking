const pool = require('../config/db');

async function removeOldCredentials() {
  const client = await pool.connect();
  try {
    console.log('--- Removing Old Hall Admin & Super Head Credentials from PostgreSQL ---');
    await client.query('BEGIN');

    // 1. Ensure foreign keys on booking tables allow unlinking deleted user references without deleting booking data
    await client.query(`
      ALTER TABLE booking_history ALTER COLUMN action_by DROP NOT NULL;
    `);

    // 2. Unlink admin_id and checked_by for Hall Admin (role = 'ADMIN' or email = 'admin@college.edu')
    const adminUsers = await client.query(
      "SELECT id, email FROM users WHERE role = 'ADMIN' OR LOWER(email) = 'admin@college.edu'"
    );
    const superHeadUsers = await client.query(
      "SELECT id, email FROM users WHERE role = 'SUPER_HEAD' OR LOWER(email) = 'superhead@college.edu'"
    );

    const adminIds = adminUsers.rows.map(u => u.id);
    const superIds = superHeadUsers.rows.map(u => u.id);
    const allTargetIds = [...adminIds, ...superIds];

    console.log(`Found Hall Admin IDs to remove: ${adminIds.join(', ') || 'none'}`);
    console.log(`Found Super Head IDs to remove: ${superIds.join(', ') || 'none'}`);

    if (adminIds.length > 0) {
      await client.query('UPDATE bookings SET admin_id = NULL WHERE admin_id = ANY($1)', [adminIds]);
      await client.query('UPDATE booking_arrangements SET checked_by = NULL WHERE checked_by = ANY($1)', [adminIds]);
    }

    if (allTargetIds.length > 0) {
      await client.query('UPDATE booking_history SET action_by = NULL WHERE action_by = ANY($1)', [allTargetIds]);
      
      // 3. Delete ONLY the old Hall Admin and Super Head accounts from users table
      const deleteRes = await client.query(
        'DELETE FROM users WHERE id = ANY($1) RETURNING id, full_name, email, role',
        [allTargetIds]
      );
      console.log(`✅ Removed ${deleteRes.rows.length} accounts from users table:`);
      deleteRes.rows.forEach(r => console.log(`   - ID: ${r.id}, Name: ${r.full_name}, Email: ${r.email}, Role: ${r.role}`));
    }

    await client.query('COMMIT');
    console.log('✅ Transaction committed successfully.');

    // 4. Verify remaining users in DB
    const remainingUsers = await client.query('SELECT id, full_name, email, role, department FROM users ORDER BY role, id');
    console.log('\n--- Current Users in PostgreSQL Database ---');
    console.table(remainingUsers.rows);

    // 5. Verify auditoriums data intact
    const auds = await client.query('SELECT id, name, location, capacity, admin_name, admin_email FROM auditoriums ORDER BY id ASC');
    console.log('\n--- Auditoriums Intact Verification ---');
    console.table(auds.rows);

    console.log('\n--- Removal completed successfully ---');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Error removing credentials:', error);
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  removeOldCredentials()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = removeOldCredentials;
