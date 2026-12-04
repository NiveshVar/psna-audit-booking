const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function initDb() {
  try {
    console.log('--- Initializing Database Schema ---');
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    await pool.query(schemaSql);
    console.log('✅ Schema tables & indexes created successfully.');

    console.log('--- Seeding Default Data ---');
    
    // Default Auditoriums
    const auditoriums = [
      {
        name: 'SRL Auditorium',
        location: 'Academic Block B',
        capacity: 500,
        facilities: JSON.stringify(['4K Projector', 'Dolby Sound System', 'Central AC', 'Stage Lighting', 'Podium', 'Chairs'])
      },
      {
        name: 'Civil Mech Auditorium',
        location: 'Main Block',
        capacity: 1200,
        facilities: JSON.stringify(['Stage lighting', 'Green rooms', 'Live stream', 'Balcony Seating', 'AC', 'Podium'])
      },
      {
        name: 'Shanon Hall',
        location: 'North Campus',
        capacity: 800,
        facilities: JSON.stringify(['Open air acoustics', 'Sound system', 'Stage & Spotlight', 'AC', 'Wireless Microphones'])
      }
    ];

    for (const aud of auditoriums) {
      await pool.query(
        `INSERT INTO auditoriums (name, location, capacity, facilities) 
         VALUES ($1, $2, $3, $4) ON CONFLICT (name) DO NOTHING`,
        [aud.name, aud.location, aud.capacity, aud.facilities]
      );
    }
    console.log('✅ Default Auditoriums seeded.');

    // Seed 12 College Departments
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
        `INSERT INTO departments (code, name) 
         VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`,
        [d.code, d.name]
      );
    }
    console.log('✅ Standard College Departments seeded.');
    console.log('ℹ️ Real staff data (HOD, Dean, Principal, Hall Admin) is managed via Super Head Dashboard.');

    process.exit(0);
  } catch (error) {
    console.error('❌ Database initialization error:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  initDb();
}

module.exports = initDb;
