const { Pool, types } = require('pg');
require('dotenv').config();

// Tell node-postgres to return DATE (OID 1082) as raw string 'YYYY-MM-DD' without timezone distortion
types.setTypeParser(1082, (val) => val);

const { getConnectionConfig, usesDatabaseUrl } = require('./dbConfig');

const pool = new Pool(getConnectionConfig({
  max: usesDatabaseUrl() ? 10 : 20,
  idleTimeoutMillis: 30000,
  // Hosted free databases sleep when idle and take a few seconds to wake up
  connectionTimeoutMillis: usesDatabaseUrl() ? 15000 : 2000,
}));

pool.on('connect', () => {
  // Connected to PG
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client in PostgreSQL pool', err);
});

module.exports = pool;


