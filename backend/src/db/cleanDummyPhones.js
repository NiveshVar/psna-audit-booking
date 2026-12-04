const pool = require('../config/db');

async function cleanPhoneNumbers() {
  try {
    const dummyPhones = [
      '9842111223',
      '9443277889',
      '9443199000',
      '9894033445',
      '+91 98421 11223',
      '+91 98421 44556',
      '+91 94432 77889',
      '+91 94431 99000',
      '+91 98940 33445',
      '9443200001'
    ];

    await pool.query(
      `UPDATE users SET phone_number = NULL WHERE phone_number = ANY($1::varchar[])`,
      [dummyPhones]
    );

    await pool.query(
      `UPDATE departments SET phone = NULL WHERE phone = ANY($1::varchar[])`,
      [dummyPhones]
    );

    console.log('✅ Cleaned dummy phone numbers from PostgreSQL.');
    process.exit(0);
  } catch (err) {
    console.error('Error cleaning phones:', err);
    process.exit(1);
  }
}

cleanPhoneNumbers();
