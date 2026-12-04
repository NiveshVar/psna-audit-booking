const { Pool, types } = require('pg');
require('dotenv').config();

// Tell node-postgres to return DATE (OID 1082) as raw string 'YYYY-MM-DD' without timezone distortion
types.setTypeParser(1082, (val) => val);

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'auditorium_db',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('connect', () => {
  // Connected to PG
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client in PostgreSQL pool', err);
});

module.exports = pool;


