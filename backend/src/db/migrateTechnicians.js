const pool = require('../config/db');

async function migrateTechnicians() {
  const client = await pool.connect();
  try {
    console.log('Running migration for allocated technicians and duty staff...');
    await client.query('BEGIN');

    // Ensure columns exist on bookings table
    await client.query(`
      ALTER TABLE bookings 
      ADD COLUMN IF NOT EXISTS allocated_worker_name TEXT,
      ADD COLUMN IF NOT EXISTS allocated_worker_phone TEXT,
      ADD COLUMN IF NOT EXISTS allocated_technicians JSONB DEFAULT '[]'::jsonb;
    `);

    await client.query('COMMIT');
    console.log('✅ Migration completed successfully: allocated_worker_name, allocated_worker_phone, and allocated_technicians are ready.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err.message);
  } finally {
    client.release();
    process.exit(0);
  }
}

migrateTechnicians();
