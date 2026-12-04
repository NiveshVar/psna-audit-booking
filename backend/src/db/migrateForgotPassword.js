const pool = require('../config/db');

async function migrateForgotPassword() {
  try {
    console.log('--- Migrating Users Table for Password Reset ---');
    await pool.query(`
      ALTER TABLE users 
      ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255),
      ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMP WITH TIME ZONE;
    `);
    console.log('✅ reset_token & reset_token_expires columns added successfully.');
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration error:', error);
    process.exit(1);
  }
}

migrateForgotPassword();
