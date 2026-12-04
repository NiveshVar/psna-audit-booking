const pool = require('../config/db');

async function migrateAuditoriumImages() {
  console.log('--- Migrating Auditoriums Image & Admin Mapping ---');
  try {
    // 1. Add image_url column if not present
    await pool.query(`
      ALTER TABLE auditoriums 
      ADD COLUMN IF NOT EXISTS image_url VARCHAR(255)
    `);
    console.log('✅ Column image_url added or verified in auditoriums table.');

    // 2. Set default images for existing standard auditoriums
    await pool.query(`
      UPDATE auditoriums 
      SET image_url = '/srl.jpg' 
      WHERE (LOWER(name) LIKE '%srl%') AND (image_url IS NULL OR image_url = '')
    `);

    await pool.query(`
      UPDATE auditoriums 
      SET image_url = '/civil.jpg' 
      WHERE (LOWER(name) LIKE '%civil%' OR LOWER(name) LIKE '%mech%') AND (image_url IS NULL OR image_url = '')
    `);

    await pool.query(`
      UPDATE auditoriums 
      SET image_url = '/shanon.jpg' 
      WHERE (LOWER(name) LIKE '%shanon%') AND (image_url IS NULL OR image_url = '')
    `);

    // 3. Fix any invalid email domain typos in auditoriums table
    // Fix gamil.com -> gmail.com, gmail.con -> gmail.com
    await pool.query(`
      UPDATE auditoriums 
      SET admin_email = REPLACE(admin_email, 'gamil.com', 'gmail.com') 
      WHERE admin_email LIKE '%@gamil.com%'
    `);

    await pool.query(`
      UPDATE auditoriums 
      SET admin_email = REPLACE(admin_email, 'gmail.con', 'gmail.com') 
      WHERE admin_email LIKE '%@gmail.con%'
    `);

    const result = await pool.query('SELECT id, name, image_url, admin_name, admin_email FROM auditoriums ORDER BY id ASC');
    console.table(result.rows);
    console.log('✅ Auditorium migration completed successfully.');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error during auditorium migration:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  migrateAuditoriumImages();
}

module.exports = migrateAuditoriumImages;
