const pool = require('../config/db');

async function migrateStaff() {
  try {
    console.log('--- Checking & Migrating Staff DB Schema ---');
    
    // 1. Ensure departments table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS departments (
        id SERIAL PRIMARY KEY,
        code VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(150) UNIQUE NOT NULL,
        hod_name VARCHAR(150),
        hod_email VARCHAR(150),
        phone VARCHAR(50),
        office VARCHAR(150),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2. Ensure auditoriums table has admin_name and admin_email columns
    await pool.query(`
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS admin_name VARCHAR(150);
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS admin_email VARCHAR(150);
    `);

    // 3. Seed the 12 standard departments if not present
    const standardDepts = [
      { code: 'CSE', name: 'Computer Science & Engineering' },
      { code: 'ECE', name: 'Electronics & Communication' },
      { code: 'MECH', name: 'Mechanical Engineering' },
      { code: 'IT', name: 'Information Technology' },
      { code: 'EEE', name: 'Electrical Engineering' },
      { code: 'CIVIL', name: 'Civil Engineering' },
      { code: 'AI&DS', name: 'Artificial Intelligence & Data Science' },
      { code: 'CSBS', name: 'Computer Science & Business Systems' },
      { code: 'BME', name: 'Biomedical Engineering' },
      { code: 'CHEM', name: 'Chemical Engineering' },
      { code: 'BT', name: 'Biotechnology' },
      { code: 'S&H', name: 'Science & Humanities' },
    ];

    for (const d of standardDepts) {
      await pool.query(
        `INSERT INTO departments (code, name) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`,
        [d.code, d.name]
      );
    }

    console.log('✅ PostgreSQL Schema and Departments ready.');
    return true;
  } catch (error) {
    console.error('Migration error:', error);
    throw error;
  }
}

if (require.main === module) {
  migrateStaff()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = migrateStaff;
