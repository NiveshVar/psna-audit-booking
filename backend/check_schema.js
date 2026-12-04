const pool = require('./src/config/db');

async function check() {
  const res = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'bookings'");
  console.log('Bookings Columns:', res.rows.map(r => r.column_name));
  await pool.end();
}

check();
