const pool = require('../config/db');
const path = require('path');
const fs = require('fs');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');

/**
 * Automatically migrate and verify database schema on backend startup
 */
/**
 * Move auditorium photos that still live as files (frontend/public/*.jpg or backend/uploads/*) into
 * auditoriums.image_data. Runs on every start; halls already stored in the database are skipped.
 */
async function migrateAuditoriumImagesToDb() {
  const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };
  const rows = (await pool.query(
    "SELECT id, name, image_url FROM auditoriums WHERE image_data IS NULL AND image_url IS NOT NULL AND image_url <> ''"
  )).rows;
  for (const aud of rows) {
    const url = String(aud.image_url);
    if (url.startsWith('/api/')) continue;
    const file = path.basename(url.split('?')[0]);
    const candidates = url.startsWith('/uploads/')
      ? [path.join(__dirname, '../../uploads', file)]
      : [
          path.join(__dirname, '../../../frontend/public', file),
          path.join(__dirname, '../../../frontend/dist', file),
        ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) {
      console.warn(`⚠️ Auditorium image for "${aud.name}" not found on disk (${url}); upload a new one in Administration.`);
      continue;
    }
    const data = fs.readFileSync(found);
    const mime = MIME[path.extname(found).toLowerCase()] || 'image/jpeg';
    await pool.query(
      'UPDATE auditoriums SET image_data = $1, image_mimetype = $2, image_url = $3 WHERE id = $4',
      [data, mime, `/api/auditoriums/${aud.id}/image?v=${Date.now()}`, aud.id]
    );
    console.log(`✅ Stored the image for "${aud.name}" in the database.`);
  }
}

async function autoMigrate() {
  try {
    console.log('🔄 Checking database schema & running auto-migrations...');

    // Ensure Stage B notification, subscription, and push outbox tables exist
    const ensureStageBTables = async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          booking_id INT REFERENCES bookings(id) ON DELETE CASCADE,
          booking_ref VARCHAR(30),
          event_type VARCHAR(60) NOT NULL,
          title VARCHAR(160) NOT NULL,
          message TEXT NOT NULL,
          action_url VARCHAR(255) NOT NULL,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          dedupe_key VARCHAR(160) UNIQUE NOT NULL,
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          read_at TIMESTAMP WITH TIME ZONE,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications (user_id, created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id) WHERE is_read = FALSE;

        CREATE TABLE IF NOT EXISTS push_subscriptions (
          id SERIAL PRIMARY KEY,
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          endpoint TEXT UNIQUE NOT NULL,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          user_agent VARCHAR(255),
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          last_used_at TIMESTAMP WITH TIME ZONE,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_active ON push_subscriptions (user_id) WHERE is_active = TRUE;

        CREATE TABLE IF NOT EXISTS push_outbox (
          id SERIAL PRIMARY KEY,
          notification_id INT NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          payload JSONB NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
          attempts INT NOT NULL DEFAULT 0,
          max_attempts INT NOT NULL DEFAULT 5,
          next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_error TEXT,
          sent_at TIMESTAMP WITH TIME ZONE,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX IF NOT EXISTS idx_push_outbox_pending ON push_outbox (next_attempt_at ASC, id ASC) WHERE status IN ('PENDING', 'FAILED');
      `);
    };

    // 1. Create / verify ENUM types
    await pool.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
          CREATE TYPE user_role AS ENUM ('HOD', 'DEAN', 'PRINCIPAL', 'ADMIN', 'SUPER_HEAD', 'SUPER_ADMIN', 'TECHNICIAN', 'MANAGEMENT');
        ELSE
          -- Ensure all possible enum values are present
          IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'SUPER_HEAD') THEN
            ALTER TYPE user_role ADD VALUE 'SUPER_HEAD';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'SUPER_ADMIN') THEN
            ALTER TYPE user_role ADD VALUE 'SUPER_ADMIN';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'TECHNICIAN') THEN
            ALTER TYPE user_role ADD VALUE 'TECHNICIAN';
          END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid WHERE t.typname = 'user_role' AND e.enumlabel = 'MANAGEMENT') THEN
            ALTER TYPE user_role ADD VALUE 'MANAGEMENT';
          END IF;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_status') THEN
          CREATE TYPE booking_status AS ENUM (
            'PENDING_DEAN',
            'APPROVED_BY_DEAN',
            'REJECTED_BY_DEAN',
            'PENDING_PRINCIPAL',
            'APPROVED_BY_PRINCIPAL',
            'REJECTED_BY_PRINCIPAL',
            'PENDING_ADMIN',
            'ADMIN_CHECKING',
            'ARRANGEMENTS_CHECKED',
            'CONFIRMED',
            'CANCELLED'
          );
        END IF;
      END
      $$;
    `);

    // 2. Ensure departments table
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

    // 3. Ensure users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        full_name VARCHAR(100),
        email VARCHAR(150) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role user_role NOT NULL,
        department VARCHAR(100),
        phone_number VARCHAR(20),
        reset_token VARCHAR(255),
        reset_token_expires TIMESTAMP WITH TIME ZONE,
        reset_attempts INT NOT NULL DEFAULT 0,
        token_version INT NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE users ALTER COLUMN full_name DROP NOT NULL;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMP WITH TIME ZONE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_attempts INT NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;
    `);

    // 4. Ensure auditoriums table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS auditoriums (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) UNIQUE NOT NULL,
        location VARCHAR(150),
        capacity INT NOT NULL,
        facilities JSONB DEFAULT '[]'::jsonb,
        image_url VARCHAR(255),
        admin_name VARCHAR(150),
        admin_email VARCHAR(150),
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Add missing columns if auditoriums already existed without them
    await pool.query(`
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS image_url VARCHAR(255);
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS admin_name VARCHAR(150);
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS admin_email VARCHAR(150);
    `);

    // 5. Ensure bookings table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id SERIAL PRIMARY KEY,
        booking_ref VARCHAR(30) UNIQUE NOT NULL,
        auditorium_id INT NOT NULL REFERENCES auditoriums(id) ON DELETE RESTRICT,
        hod_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        event_name VARCHAR(150) NOT NULL,
        event_purpose VARCHAR(255) NOT NULL,
        event_description TEXT,
        department VARCHAR(100) NOT NULL,
        event_date DATE NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        duration_hours NUMERIC(4,2) NOT NULL,
        period_slot VARCHAR(100) NOT NULL,
        participant_count INT,
        poster_url VARCHAR(255),
        required_arrangements JSONB DEFAULT '[]'::jsonb,
        additional_requirements TEXT,
        status booking_status NOT NULL DEFAULT 'PENDING_DEAN',
        rejection_reason TEXT,
        admin_remarks TEXT,
        dean_id INT REFERENCES users(id),
        dean_action_at TIMESTAMP WITH TIME ZONE,
        principal_id INT REFERENCES users(id),
        principal_action_at TIMESTAMP WITH TIME ZONE,
        admin_id INT REFERENCES users(id),
        admin_action_at TIMESTAMP WITH TIME ZONE,
        booking_staff_name VARCHAR(150),
        booking_staff_phone VARCHAR(50),
        allocated_worker_name VARCHAR(150),
        allocated_worker_phone VARCHAR(50),
        allocated_technicians JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Add missing columns to bookings table if it already existed without them
    await pool.query(`
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_staff_name VARCHAR(150);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS booking_staff_phone VARCHAR(50);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS allocated_technicians JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS allocated_worker_name VARCHAR(150);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS allocated_worker_phone VARCHAR(50);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS poster_data BYTEA;
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS poster_mimetype VARCHAR(100);
    `);

    // Safe migration of existing disk posters to BYTEA without deleting disk files
    try {
      const existingDiskPosters = await pool.query(
        "SELECT id, poster_url FROM bookings WHERE poster_url IS NOT NULL AND poster_data IS NULL"
      );
      for (const row of existingDiskPosters.rows) {
        if (row.poster_url && row.poster_url.startsWith('/uploads/')) {
          const filename = path.basename(row.poster_url);
          const diskPath = path.join(__dirname, '../../uploads', filename);
          if (fs.existsSync(diskPath)) {
            const fileBuffer = fs.readFileSync(diskPath);
            const ext = path.extname(filename).toLowerCase();
            let mime = 'image/jpeg';
            if (ext === '.png') mime = 'image/png';
            else if (ext === '.webp') mime = 'image/webp';
            else if (ext === '.gif') mime = 'image/gif';

            await pool.query(
              `UPDATE bookings 
               SET poster_data = $1, 
                   poster_mimetype = $2, 
                   poster_url = $3 
               WHERE id = $4`,
              [fileBuffer, mime, `/api/bookings/${row.id}/poster`, row.id]
            );
            console.log(`✅ Migrated existing poster for booking #${row.id} into BYTEA column.`);
          }
        }
      }
    } catch (migErr) {
      console.warn('⚠️ Existing poster BYTEA migration notice:', migErr.message);
    }

    // 6. Ensure booking_arrangements and booking_history tables
    await pool.query(`
      CREATE TABLE IF NOT EXISTS booking_arrangements (
        id SERIAL PRIMARY KEY,
        booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        arrangement_item VARCHAR(100) NOT NULL,
        is_checked BOOLEAN DEFAULT FALSE,
        admin_remarks TEXT,
        checked_by INT REFERENCES users(id),
        checked_at TIMESTAMP WITH TIME ZONE
      );

      CREATE TABLE IF NOT EXISTS booking_history (
        id SERIAL PRIMARY KEY,
        booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        action_by INT NOT NULL REFERENCES users(id),
        action_role user_role NOT NULL,
        action_name VARCHAR(50) NOT NULL,
        previous_status booking_status,
        new_status booking_status NOT NULL,
        comments_or_reason TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 7. Seed standard departments if empty
    const deptCount = await pool.query('SELECT COUNT(*) FROM departments');
    if (parseInt(deptCount.rows[0].count, 10) === 0) {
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
      console.log('✅ Seeded default college departments.');
    }

    // 8. Seed default auditoriums if empty
    const audCount = await pool.query('SELECT COUNT(*) FROM auditoriums');
    if (parseInt(audCount.rows[0].count, 10) === 0) {
      const auditoriums = [
        {
          name: 'SRL Auditorium',
          location: 'Academic Block B',
          capacity: 500,
          image_url: '/srl.jpg',
          facilities: JSON.stringify(['4K Projector', 'Dolby Sound System', 'Central AC', 'Stage Lighting', 'Podium', 'Chairs'])
        },
        {
          name: 'Civil Mech Auditorium',
          location: 'Main Block',
          capacity: 1200,
          image_url: '/civil.jpg',
          facilities: JSON.stringify(['Stage lighting', 'Green rooms', 'Live stream', 'Balcony Seating', 'AC', 'Podium'])
        },
        {
          name: 'Shanon Hall',
          location: 'North Campus',
          capacity: 800,
          image_url: '/shanon.jpg',
          facilities: JSON.stringify(['Open air acoustics', 'Sound system', 'Stage & Spotlight', 'AC', 'Wireless Microphones'])
        }
      ];
      for (const aud of auditoriums) {
        await pool.query(
          `INSERT INTO auditoriums (name, location, capacity, facilities, image_url) 
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (name) DO NOTHING`,
          [aud.name, aud.location, aud.capacity, aud.facilities, aud.image_url]
        );
      }
      console.log('✅ Seeded default auditoriums.');
    }

    // 9. The Hall Admin is the system administrator (the separate Super Head role is retired).
    //    No default credentials are seeded; create or reset the account with `npm run admin:reset`.
    const adminCount = await pool.query("SELECT COUNT(*) FROM users WHERE role = 'ADMIN'");
    if (parseInt(adminCount.rows[0].count, 10) === 0) {
      console.warn('⚠️  No Hall Admin account exists. Create one with: npm run admin:reset -- <email> <password> "<name>"');
    }

    // 10. Ensure updated_at column exists in users table
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
    `);

    await ensureStageBTables();

    // 12. Normalize HOD accounts & department labels to department-based identifiers (no personal HOD names)
    const hodUsersRes = await pool.query(
      "SELECT id, department, full_name FROM users WHERE role = 'HOD'"
    );
    for (const u of hodUsersRes.rows) {
      const targetLabel = formatDepartmentHodLabel(u.department);
      if (u.full_name !== targetLabel) {
        await pool.query('UPDATE users SET full_name = $1 WHERE id = $2', [targetLabel, u.id]);
      }
    }

    const deptRowsRes = await pool.query('SELECT id, code, name, hod_name, hod_email FROM departments');
    for (const d of deptRowsRes.rows) {
      const hasEmail = Boolean(d.hod_email && String(d.hod_email).trim());
      const targetHodName = hasEmail ? formatDepartmentHodLabel(d.code || d.name) : null;
      if (d.hod_name !== targetHodName) {
        await pool.query('UPDATE departments SET hod_name = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [
          targetHodName,
          d.id,
        ]);
      }
    }

    // 13. Approval flow v2: Department / Principal / Management -> Dean (final) -> Hall Admin assigns technicians
    await pool.query(`
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS letter_data BYTEA;
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS letter_mimetype VARCHAR(100);
      ALTER TABLE bookings ADD COLUMN IF NOT EXISTS letter_filename VARCHAR(255);

      CREATE TABLE IF NOT EXISTS event_reports (
        id SERIAL PRIMARY KEY,
        booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
        reported_by INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        reporter_role VARCHAR(30) NOT NULL,
        report_type VARCHAR(30) NOT NULL DEFAULT 'NO_SHOW',
        remarks TEXT,
        status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
        forwarded_by INT REFERENCES users(id),
        forwarded_at TIMESTAMP WITH TIME ZONE,
        dean_remarks TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (booking_id, reported_by)
      );
      CREATE INDEX IF NOT EXISTS idx_event_reports_status ON event_reports (status, created_at DESC);
      ALTER TABLE event_reports ADD COLUMN IF NOT EXISTS cancelled_by INT REFERENCES users(id);
      ALTER TABLE event_reports ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE event_reports ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
      -- Auditorium photos are stored in the database (served by GET /api/auditoriums/:id/image)
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS image_data BYTEA;
      ALTER TABLE auditoriums ADD COLUMN IF NOT EXISTS image_mimetype VARCHAR(100);
      -- Expected participants is no longer asked for on the booking form
      ALTER TABLE bookings ALTER COLUMN participant_count DROP NOT NULL;
      -- Full backups taken by the Dean / Hall Admin (button) or the db:backup command; drives the 15-day reminder
      CREATE TABLE IF NOT EXISTS backup_log (
        id SERIAL PRIMARY KEY,
        taken_by INT REFERENCES users(id) ON DELETE SET NULL,
        taken_by_name VARCHAR(255),
        taken_by_role VARCHAR(30),
        source VARCHAR(20) NOT NULL DEFAULT 'app',
        size_bytes BIGINT,
        row_counts JSONB,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_backup_log_created ON backup_log (created_at DESC);
    `);

    // Requests caught mid-way in the retired Principal step now wait for the Dean,
    // and Dean-approved requests awaiting the retired Hall Admin confirmation are confirmed.
    const movedToDean = await pool.query(
      "UPDATE bookings SET status = 'PENDING_DEAN', updated_at = NOW() WHERE status IN ('PENDING_PRINCIPAL', 'APPROVED_BY_PRINCIPAL') RETURNING id"
    );
    const movedToConfirmed = await pool.query(
      "UPDATE bookings SET status = 'CONFIRMED', updated_at = NOW() WHERE status IN ('APPROVED_BY_DEAN', 'PENDING_ADMIN', 'ADMIN_CHECKING', 'ARRANGEMENTS_CHECKED') RETURNING id"
    );
    if (movedToDean.rowCount || movedToConfirmed.rowCount) {
      console.log(`✅ Approval flow v2: ${movedToDean.rowCount} request(s) moved to Dean, ${movedToConfirmed.rowCount} confirmed.`);
    }

    await migrateAuditoriumImagesToDb();

    console.log('✅ Database auto-migration completed successfully.');
    return true;
  } catch (error) {
    console.error('❌ Auto-migration error:', error);
    return false;
  }
}

module.exports = autoMigrate;
