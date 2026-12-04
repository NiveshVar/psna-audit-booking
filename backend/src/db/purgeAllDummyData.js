const pool = require('../config/db');

async function purgeAllDummyData() {
  try {
    console.log('🧹 Starting database purge of dummy data...');

    // 1. Truncate all bookings and related tables
    console.log('🗑️  Truncating bookings, booking_arrangements, and booking_history...');
    await pool.query(`TRUNCATE TABLE booking_arrangements, booking_history, bookings RESTART IDENTITY CASCADE;`);

    // 2. Clear HOD and contact info from departments
    console.log('🏛️  Resetting HOD assignments in departments...');
    await pool.query(`
      UPDATE departments 
      SET hod_name = NULL, hod_email = NULL, phone = NULL, office = NULL, updated_at = CURRENT_TIMESTAMP;
    `);

    // 3. Clear admin assignment from auditoriums
    console.log('🎭 Resetting admin assignments in auditoriums...');
    await pool.query(`
      UPDATE auditoriums 
      SET admin_name = NULL, admin_email = NULL;
    `);

    // 4. Delete all users except SUPER_HEAD
    console.log('👤 Deleting all staff users except SUPER_HEAD...');
    const userDeleteResult = await pool.query(`
      DELETE FROM users WHERE role NOT IN ('SUPER_HEAD', 'SUPER_ADMIN');
    `);
    console.log(`Deleted ${userDeleteResult.rowCount} dummy users.`);

    // 5. Verification queries
    const userRows = await pool.query(`SELECT id, full_name, email, role, department FROM users;`);
    const bookingCount = await pool.query(`SELECT COUNT(*) FROM bookings;`);
    const deptCount = await pool.query(`SELECT COUNT(*) FROM departments;`);
    const audCount = await pool.query(`SELECT COUNT(*) FROM auditoriums;`);

    console.log('\n================ DATABASE STATUS AFTER PURGE ================');
    console.log(`📊 Bookings Count: ${bookingCount.rows[0].count}`);
    console.log(`🏛️  Departments Count: ${deptCount.rows[0].count} (All HOD fields set to NULL)`);
    console.log(`🎭 Auditoriums Count: ${audCount.rows[0].count} (Admin info cleared)`);
    console.log(`👥 Remaining Users:`);
    console.table(userRows.rows);
    console.log('=============================================================\n');
    console.log('✅ Purge complete! Database is fresh and ready for Super Head entry.');
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Error during purge:', error);
    process.exit(1);
  }
}

purgeAllDummyData();
