const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function migrateSuperAdmin() {
  try {
    console.log('--- Migrating User Roles & Seeding Default Super Admin ---');

    // 1. Add SUPER_ADMIN to user_role ENUM if not already present
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_type typ
          JOIN pg_enum enu ON typ.oid = enu.enumtypid
          WHERE typ.typname = 'user_role' AND enu.enumlabel = 'SUPER_ADMIN'
        ) THEN
          ALTER TYPE user_role ADD VALUE 'SUPER_ADMIN';
        END IF;
      END $$;
    `);
    console.log('✅ SUPER_ADMIN enum value verified.');

    // 2. Hash default passwords
    const salt = await bcrypt.genSalt(10);
    const superAdminPasswordHash = await bcrypt.hash('superadmin123', salt);
    const adminPasswordHash = await bcrypt.hash('password123', salt);

    // 3. Upsert Super Admin (Website Management Admin)
    await pool.query(`
      INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
      VALUES ('Website Maintenance Admin', 'superadmin@college.edu', $1, 'SUPER_ADMIN', 'IT & Web Services', '9876543200')
      ON CONFLICT (email) DO UPDATE 
      SET role = 'SUPER_ADMIN', password_hash = $1, full_name = 'Website Maintenance Admin'
    `, [superAdminPasswordHash]);
    console.log('✅ Website Maintenance Admin seeded: superadmin@college.edu / superadmin123');

    // 4. Ensure Auditorium Admin exists
    await pool.query(`
      INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
      VALUES ('Auditorium Estate In-Charge', 'auditorium.admin@college.edu', $1, 'ADMIN', 'Estate & Facilities Management', '9876543214')
      ON CONFLICT (email) DO UPDATE 
      SET role = 'ADMIN', password_hash = $1, full_name = 'Auditorium Estate In-Charge'
    `, [adminPasswordHash]);
    console.log('✅ Auditorium Admin seeded: auditorium.admin@college.edu / password123');

    process.exit(0);
  } catch (error) {
    console.error('❌ Migration error:', error);
    process.exit(1);
  }
}

migrateSuperAdmin();
