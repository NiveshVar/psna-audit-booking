const pool = require('../config/db');

async function cleanupDummyUsers() {
  try {
    const dummyEmails = [
      'hod.cs@college.edu',
      'hod.civil@college.edu',
      'hod.cse@college.edu',
      'hod.ece@college.edu',
      'dean@college.edu',
      'dean.academics@college.edu',
      'principal@college.edu',
      'admin@college.edu',
      'auditorium.head@college.edu',
    ];

    // Delete dummy user records if not referenced by foreign keys (or clear dummy associations)
    for (const email of dummyEmails) {
      try {
        await pool.query('DELETE FROM users WHERE email = $1', [email]);
      } catch (err) {
        // If referenced by foreign key in old test bookings, update their names to empty or neutral placeholder until Super Head configures them
        await pool.query(
          "UPDATE users SET full_name = 'Staff Member', email = $1 WHERE email = $1",
          [email]
        );
      }
    }

    console.log('✅ Dummy staff seed records cleaned.');
  } catch (error) {
    console.error('Cleanup error:', error);
  } finally {
    process.exit(0);
  }
}

cleanupDummyUsers();
