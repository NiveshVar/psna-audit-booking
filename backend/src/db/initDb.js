const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const pool = require('../config/db');
const { usesDatabaseUrl } = require('../config/dbConfig');

// Create the target database if it does not exist yet (connects to the default 'postgres' DB)
async function ensureDatabaseExists() {
  if (usesDatabaseUrl()) return; // hosted database is created by the provider
  const dbName = process.env.DB_NAME || 'auditorium_db';
  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_ADMIN_DATABASE || 'postgres',
  });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (exists.rowCount === 0) {
      const safeName = '"' + dbName.replace(/"/g, '""') + '"';
      await client.query(`CREATE DATABASE ${safeName}`);
      console.log(`✅ Database "${dbName}" created.`);
    } else {
      console.log(`ℹ️ Database "${dbName}" already exists.`);
    }
  } finally {
    await client.end();
  }
}

// Refuse to wipe a database that already holds users, unless --force is passed
async function assertSafeToReset() {
  if (process.argv.includes('--force')) return;
  const res = await pool.query("SELECT to_regclass('public.users') AS t");
  if (!res.rows[0].t) return;
  const count = await pool.query('SELECT COUNT(*)::int AS n FROM users');
  if (count.rows[0].n > 0) {
    console.error(`❌ The database already has ${count.rows[0].n} user(s). db:init would DELETE all data.`);
    console.error('   To really reset it, run: npm run db:init -- --force');
    process.exit(1);
  }
}

async function initDb() {
  try {
    await ensureDatabaseExists();
    await assertSafeToReset();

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
