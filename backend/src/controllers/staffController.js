const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');

/**
 * Get all staff and role mappings from PostgreSQL
 */
const getAllStaff = async (req, res) => {
  try {
    const role = String(req.user?.role || '').toUpperCase().trim();
    // The Hall Admin is the system administrator and gets the full directory
    const isSuperHead = role === 'SUPER_HEAD' || role === 'SUPER_ADMIN' || role === 'ADMIN';

    // Always return auditorium directory
    const audRes = await pool.query(
      'SELECT id, name, location, capacity, is_active FROM auditoriums ORDER BY id ASC'
    );

    if (!isSuperHead) {
      // Non-SuperHead authenticated campus users get only non-sensitive department metadata (no personal emails/phones or full rosters)
      const deptRes = await pool.query(
        'SELECT id, code, name, office FROM departments ORDER BY id ASC'
      );
      return res.status(200).json({
        success: true,
        departments: deptRes.rows,
        auditoriums: audRes.rows,
      });
    }

    // 1. Fetch departments
    const deptRes = await pool.query(
      'SELECT id, code, name, hod_name, hod_email, phone, office, created_at, updated_at FROM departments ORDER BY id ASC'
    );

    // 2. Fetch Dean (active DEAN users)
    const deanRes = await pool.query(
      "SELECT id, full_name AS name, email, phone_number AS phone, department FROM users WHERE role = 'DEAN' ORDER BY id DESC"
    );

    // 3. Fetch Principal (active PRINCIPAL users)
    const principalRes = await pool.query(
      "SELECT id, full_name AS name, email, phone_number AS phone, department FROM users WHERE role = 'PRINCIPAL' ORDER BY id DESC"
    );

    // 4. Fetch Hall Admin (active ADMIN users)
    const hallAdminRes = await pool.query(
      "SELECT id, full_name AS name, email, phone_number AS phone, department FROM users WHERE role = 'ADMIN' ORDER BY id DESC"
    );

    // 5. Fetch Technicians (active TECHNICIAN users)
    const techRes = await pool.query(
      `SELECT id, full_name AS technician_name, full_name AS name, email AS technician_email, email, phone_number AS technician_phone, phone_number AS phone, department AS designation, department AS role_designation, created_at, updated_at 
       FROM users WHERE role = 'TECHNICIAN' ORDER BY id ASC`
    );

    // 6. Management accounts
    const managementRes = await pool.query(
      "SELECT id, full_name AS name, email, phone_number AS phone, department FROM users WHERE role = 'MANAGEMENT' ORDER BY id ASC"
    );

    const singleHallAdmin = hallAdminRes.rows.length > 0 ? hallAdminRes.rows[0] : null;

    return res.status(200).json({
      success: true,
      departments: deptRes.rows,
      dean: deanRes.rows.length > 0 ? deanRes.rows[0] : null,
      deans: deanRes.rows,
      principal: principalRes.rows.length > 0 ? principalRes.rows[0] : null,
      principals: principalRes.rows,
      hall_admin: singleHallAdmin,
      hall_admins: hallAdminRes.rows,
      auditoriums: audRes.rows,
      technicians: techRes.rows,
      management: managementRes.rows,
    });
  } catch (error) {
    console.error('getAllStaff error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching staff records from database.',
    });
  }
};

/**
 * Save or Update HOD information for a department in PostgreSQL
 * HODs are identified strictly by department + email + phone + password (no personal name required).
 */
const saveHod = async (req, res) => {
  try {
    const { dept_id, code, name, hod_email, phone, office, password } = req.body;

    if (!hod_email || !String(hod_email).includes('@')) {
      return res.status(400).json({
        success: false,
        message: 'Valid HOD Email is required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const cleanEmail = String(hod_email).toLowerCase().trim();
    const cleanPhone = phone !== undefined && phone !== null && String(phone).trim() ? String(phone).trim() : null;

    // 1. Resolve target department first
    let deptLookup;
    if (dept_id) {
      deptLookup = await pool.query('SELECT * FROM departments WHERE id = $1', [dept_id]);
    } else if (code) {
      deptLookup = await pool.query('SELECT * FROM departments WHERE LOWER(code) = LOWER($1)', [code]);
    } else if (name) {
      deptLookup = await pool.query('SELECT * FROM departments WHERE LOWER(name) = LOWER($1)', [name]);
    } else {
      return res.status(400).json({
        success: false,
        message: 'Department identifier (id, code, or name) is required.',
      });
    }

    if (deptLookup.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Department not found in database.',
      });
    }

    const targetDept = deptLookup.rows[0];
    const cleanDeptHodLabel = formatDepartmentHodLabel(targetDept.code || targetDept.name);

    // 2. Sync / Upsert HOD in users table for authentication & role identification
    let existingUser = await pool.query(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [cleanEmail]
    );

    if (existingUser.rows.length === 0) {
      existingUser = await pool.query(
        "SELECT id FROM users WHERE role = 'HOD' AND LOWER(department) = LOWER($1) ORDER BY id ASC LIMIT 1",
        [targetDept.name]
      );
    }

    if (existingUser.rows.length === 0 && (!password || !password.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Password (minimum 8 characters) is required when creating a new HOD account.',
      });
    }

    const deptResult = await pool.query(
      `UPDATE departments
       SET hod_name = $1,
           hod_email = $2,
           phone = COALESCE($3, phone),
           office = COALESCE($4, office),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5
       RETURNING *`,
      [cleanDeptHodLabel, cleanEmail, cleanPhone, office || null, targetDept.id]
    );

    const updatedDept = deptResult.rows[0];

    if (existingUser.rows.length > 0) {
      const targetUserId = existingUser.rows[0].id;
      if (password && password.trim()) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password.trim(), salt);
        await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, department = $3, role = 'HOD', password_hash = $4, phone_number = COALESCE($5, phone_number), updated_at = CURRENT_TIMESTAMP
           WHERE id = $6`,
          [cleanDeptHodLabel, cleanEmail, updatedDept.name, passwordHash, cleanPhone, targetUserId]
        );
      } else {
        await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, department = $3, role = 'HOD', phone_number = COALESCE($4, phone_number), updated_at = CURRENT_TIMESTAMP
           WHERE id = $5`,
          [cleanDeptHodLabel, cleanEmail, updatedDept.name, cleanPhone, targetUserId]
        );
      }
    } else {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password.trim(), salt);
      await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
         VALUES ($1, $2, $3, 'HOD', $4, $5)`,
        [cleanDeptHodLabel, cleanEmail, passwordHash, updatedDept.name, cleanPhone]
      );
    }

    return res.status(200).json({
      success: true,
      message: `HOD account for ${cleanDeptHodLabel} saved successfully in PostgreSQL.`,
      department: updatedDept,
    });
  } catch (error) {
    console.error('saveHod error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error saving HOD in database.',
    });
  }
};

/**
 * Create a NEW Dean in PostgreSQL (Does not overwrite existing Dean)
 */
const addDean = async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email) {
      return res.status(400).json({
        success: false,
        message: 'Dean Name and Email are required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.toLowerCase().trim();

    // Check if email is already taken
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email address already exists in PostgreSQL.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password && password.trim() ? password.trim() : 'password123', salt);

    const resInsert = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, 'DEAN', 'Academic Administration', $4)
       RETURNING id, full_name AS name, email, phone_number AS phone, department`,
      [cleanName, cleanEmail, passwordHash, phone || null]
    );

    return res.status(201).json({
      success: true,
      message: 'New Dean account created successfully in PostgreSQL.',
      dean: resInsert.rows[0],
    });
  } catch (error) {
    console.error('addDean error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Internal server error adding Dean in database.',
    });
  }
};

/**
 * Save or Update Dean information in PostgreSQL (Edit existing Dean)
 */
const saveDean = async (req, res) => {
  try {
    const { id, name, email, phone, password } = req.body;

    if (!name || !email) {
      return res.status(400).json({
        success: false,
        message: 'Dean Name and Email are required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.toLowerCase().trim();

    let targetUserId = null;

    // 1. Check if passed ID is a valid integer
    if (id && !isNaN(parseInt(id, 10)) && Number(id) > 0) {
      const checkId = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'DEAN'", [parseInt(id, 10)]);
      if (checkId.rows.length > 0) {
        targetUserId = checkId.rows[0].id;
      }
    }

    // 2. Lookup by email match if role is DEAN
    if (!targetUserId) {
      const checkEmail = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1 AND role = 'DEAN'", [cleanEmail]);
      if (checkEmail.rows.length > 0) {
        targetUserId = checkEmail.rows[0].id;
      }
    }

    // 3. Fallback to existing DEAN user in database
    if (!targetUserId) {
      const checkRole = await pool.query("SELECT id FROM users WHERE role = 'DEAN' ORDER BY id ASC LIMIT 1");
      if (checkRole.rows.length > 0) {
        targetUserId = checkRole.rows[0].id;
      }
    }

    // Check if cleanEmail belongs to another user account
    if (targetUserId) {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2",
        [cleanEmail, targetUserId]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    } else {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1",
        [cleanEmail]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    }

    let resResult;

    if (targetUserId) {
      if (password && password.trim()) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password.trim(), salt);
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, password_hash = $3, phone_number = COALESCE($4, phone_number), department = 'Academic Administration'
           WHERE id = $5 AND role = 'DEAN'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, passwordHash, phone || null, targetUserId]
        );
      } else {
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, phone_number = COALESCE($3, phone_number), department = 'Academic Administration'
           WHERE id = $4 AND role = 'DEAN'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, phone || null, targetUserId]
        );
      }
    } else {
      const salt = await bcrypt.genSalt(10);
      const defaultPasswordHash = await bcrypt.hash(password && password.trim() ? password.trim() : 'password123', salt);
      resResult = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
         VALUES ($1, $2, $3, 'DEAN', 'Academic Administration', $4)
         RETURNING id, full_name AS name, email, phone_number AS phone, department`,
        [cleanName, cleanEmail, defaultPasswordHash, phone || null]
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Dean information updated successfully in PostgreSQL.',
      dean: resResult.rows[0],
    });
  } catch (error) {
    console.error('saveDean error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error saving Dean in database.',
    });
  }
};

/**
 * Create a NEW Principal in PostgreSQL (Does not overwrite existing Principal)
 */
const addPrincipal = async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || !email) {
      return res.status(400).json({
        success: false,
        message: 'Principal Name and Email are required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.toLowerCase().trim();

    // Check if email is already taken
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email address already exists in PostgreSQL.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password && password.trim() ? password.trim() : 'password123', salt);

    const resInsert = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, 'PRINCIPAL', 'Institutional Leadership', $4)
       RETURNING id, full_name AS name, email, phone_number AS phone, department`,
      [cleanName, cleanEmail, passwordHash, phone || null]
    );

    return res.status(201).json({
      success: true,
      message: 'New Principal account created successfully in PostgreSQL.',
      principal: resInsert.rows[0],
    });
  } catch (error) {
    console.error('addPrincipal error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Internal server error adding Principal in database.',
    });
  }
};

/**
 * Save or Update Principal information in PostgreSQL (Edit existing Principal)
 */
const savePrincipal = async (req, res) => {
  try {
    const { id, name, email, phone, password } = req.body;

    if (!name || !email) {
      return res.status(400).json({
        success: false,
        message: 'Principal Name and Email are required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.toLowerCase().trim();

    let targetUserId = null;

    // 1. Check if passed ID is a valid integer
    if (id && !isNaN(parseInt(id, 10)) && Number(id) > 0) {
      const checkId = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'PRINCIPAL'", [parseInt(id, 10)]);
      if (checkId.rows.length > 0) {
        targetUserId = checkId.rows[0].id;
      }
    }

    // 2. Lookup by email match if role is PRINCIPAL
    if (!targetUserId) {
      const checkEmail = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1 AND role = 'PRINCIPAL'", [cleanEmail]);
      if (checkEmail.rows.length > 0) {
        targetUserId = checkEmail.rows[0].id;
      }
    }

    // 3. Fallback to existing PRINCIPAL user in database
    if (!targetUserId) {
      const checkRole = await pool.query("SELECT id FROM users WHERE role = 'PRINCIPAL' ORDER BY id ASC LIMIT 1");
      if (checkRole.rows.length > 0) {
        targetUserId = checkRole.rows[0].id;
      }
    }

    // Check if cleanEmail belongs to another user account
    if (targetUserId) {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2",
        [cleanEmail, targetUserId]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    } else {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1",
        [cleanEmail]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    }

    let resResult;

    if (targetUserId) {
      if (password && password.trim()) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password.trim(), salt);
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, password_hash = $3, phone_number = COALESCE($4, phone_number), department = 'Institutional Leadership'
           WHERE id = $5 AND role = 'PRINCIPAL'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, passwordHash, phone || null, targetUserId]
        );
      } else {
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, phone_number = COALESCE($3, phone_number), department = 'Institutional Leadership'
           WHERE id = $4 AND role = 'PRINCIPAL'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, phone || null, targetUserId]
        );
      }
    } else {
      const salt = await bcrypt.genSalt(10);
      const defaultPasswordHash = await bcrypt.hash(password && password.trim() ? password.trim() : 'password123', salt);
      resResult = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
         VALUES ($1, $2, $3, 'PRINCIPAL', 'Institutional Leadership', $4)
         RETURNING id, full_name AS name, email, phone_number AS phone, department`,
        [cleanName, cleanEmail, defaultPasswordHash, phone || null]
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Principal information updated successfully in PostgreSQL.',
      principal: resResult.rows[0],
    });
  } catch (error) {
    console.error('savePrincipal error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error saving Principal in database.',
    });
  }
};

/**
 * Create a NEW Hall Admin in PostgreSQL (Enforces exactly ONE Hall Admin system-wide)
 */
const addHallAdmin = async (req, res) => {
  try {
    const { name, admin_name, email, admin_email, password, phone } = req.body;
    const cleanName = (name || admin_name || '').trim();
    const cleanEmail = (email || admin_email || '').toLowerCase().trim();

    if (!cleanName || !cleanEmail) {
      return res.status(400).json({
        success: false,
        message: 'Hall Admin Name and Email are required.',
      });
    }

    if (!password || !password.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Password is required for Hall Admin account creation.',
      });
    }

    if (password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    // Enforce ONE Hall Admin system-wide
    const existingAdmins = await pool.query("SELECT id FROM users WHERE role = 'ADMIN'");
    if (existingAdmins.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Only one Hall Admin is allowed. Please edit the existing Hall Admin instead.',
      });
    }

    // Check if email already exists
    const existingEmail = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [cleanEmail]);
    if (existingEmail.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email address already exists in PostgreSQL.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password.trim(), salt);

    const resInsert = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, 'ADMIN', 'Campus Infrastructure & Events', $4)
       RETURNING id, full_name AS name, email, phone_number AS phone, department`,
      [cleanName, cleanEmail, passwordHash, phone || null]
    );

    return res.status(201).json({
      success: true,
      message: 'Hall Admin account created successfully in PostgreSQL.',
      hall_admin: resInsert.rows[0],
    });
  } catch (error) {
    console.error('addHallAdmin error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Internal server error adding Hall Admin in database.',
    });
  }
};

/**
 * Save or Update single Hall Admin information in PostgreSQL (Edit existing Hall Admin)
 */
const saveHallAdmin = async (req, res) => {
  try {
    const { id, name, admin_name, email, admin_email, phone, password } = req.body;
    const cleanName = (name || admin_name || '').trim();
    const cleanEmail = (email || admin_email || '').toLowerCase().trim();

    if (!cleanName || !cleanEmail) {
      return res.status(400).json({
        success: false,
        message: 'Hall Admin Name and Email are required.',
      });
    }

    if (password && password.trim() && password.trim().length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    let targetUserId = null;

    // 1. Check if passed ID is a valid integer
    if (id && !isNaN(parseInt(id, 10)) && Number(id) > 0) {
      const checkId = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'ADMIN'", [parseInt(id, 10)]);
      if (checkId.rows.length > 0) {
        targetUserId = checkId.rows[0].id;
      }
    }

    // 2. Lookup by email match if role is ADMIN
    if (!targetUserId) {
      const checkEmail = await pool.query("SELECT id FROM users WHERE LOWER(email) = $1 AND role = 'ADMIN'", [cleanEmail]);
      if (checkEmail.rows.length > 0) {
        targetUserId = checkEmail.rows[0].id;
      }
    }

    // 3. Fallback to existing ADMIN user in database
    if (!targetUserId) {
      const checkRole = await pool.query("SELECT id FROM users WHERE role = 'ADMIN' ORDER BY id ASC LIMIT 1");
      if (checkRole.rows.length > 0) {
        targetUserId = checkRole.rows[0].id;
      }
    }

    // Check if cleanEmail belongs to another user account
    if (targetUserId) {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2",
        [cleanEmail, targetUserId]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    } else {
      const emailConflict = await pool.query(
        "SELECT id FROM users WHERE LOWER(email) = $1",
        [cleanEmail]
      );
      if (emailConflict.rows.length > 0) {
        return res.status(400).json({
          success: false,
          message: 'A user with this email address already exists in PostgreSQL.',
        });
      }
    }

    let resResult;

    if (targetUserId) {
      if (password && password.trim()) {
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password.trim(), salt);
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, password_hash = $3, phone_number = COALESCE($4, phone_number), department = 'Campus Infrastructure & Events'
           WHERE id = $5 AND role = 'ADMIN'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, passwordHash, phone || null, targetUserId]
        );
      } else {
        resResult = await pool.query(
          `UPDATE users 
           SET full_name = $1, email = $2, phone_number = COALESCE($3, phone_number), department = 'Campus Infrastructure & Events'
           WHERE id = $4 AND role = 'ADMIN'
           RETURNING id, full_name AS name, email, phone_number AS phone, department`,
          [cleanName, cleanEmail, phone || null, targetUserId]
        );
      }
    } else {
      const salt = await bcrypt.genSalt(10);
      const defaultPasswordHash = await bcrypt.hash(password && password.trim() ? password.trim() : 'admin123', salt);
      resResult = await pool.query(
        `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
         VALUES ($1, $2, $3, 'ADMIN', 'Campus Infrastructure & Events', $4)
         RETURNING id, full_name AS name, email, phone_number AS phone, department`,
        [cleanName, cleanEmail, defaultPasswordHash, phone || null]
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Hall Admin information saved successfully in PostgreSQL.',
      hall_admin: resResult.rows[0],
    });
  } catch (error) {
    console.error('saveHallAdmin error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error saving Hall Admin in database.',
    });
  }
};

/**
 * Get all Technicians from PostgreSQL
 */
const getTechnicians = async (req, res) => {
  try {
    const techRes = await pool.query(
      `SELECT id, full_name AS technician_name, full_name AS name, email AS technician_email, email, phone_number AS technician_phone, phone_number AS phone, department AS designation, department AS role_designation, created_at, updated_at 
       FROM users WHERE role = 'TECHNICIAN' ORDER BY id ASC`
    );
    return res.status(200).json({
      success: true,
      technicians: techRes.rows,
    });
  } catch (error) {
    console.error('getTechnicians error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching technicians.',
    });
  }
};

/**
 * Add a new Technician in PostgreSQL
 */
const addTechnician = async (req, res) => {
  try {
    const { name, technician_name, email, technician_email, phone, technician_phone, password, designation, role } = req.body;
    const techName = (technician_name || name || '').trim();
    const techEmail = (technician_email || email || '').trim().toLowerCase();
    const techPhone = (technician_phone || phone || '').trim();
    const techDesignation = (designation || role || 'Auditorium Controller / Technician').trim();

    if (!techName) {
      return res.status(400).json({
        success: false,
        message: 'Technician Name is required.',
      });
    }

    if (!techEmail || !techEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        message: 'Valid Technician Email is required.',
      });
    }

    if (!techPhone) {
      return res.status(400).json({
        success: false,
        message: 'Technician Phone Number is required.',
      });
    }

    const digitsOnly = techPhone.replace(/\D/g, '');
    if (digitsOnly.length !== 10) {
      return res.status(400).json({
        success: false,
        message: 'Technician Phone Number must be a valid 10-digit phone number.',
      });
    }

    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [techEmail]);
    if (existing.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A staff member or technician with this email address already exists.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const defaultPasswordHash = password && password.trim()
      ? await bcrypt.hash(password.trim(), salt)
      : await bcrypt.hash('NO_LOGIN_ACCOUNT_' + Date.now(), salt);

    const insertRes = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, 'TECHNICIAN', $4, $5)
       RETURNING id, full_name AS technician_name, full_name AS name, email AS technician_email, email, phone_number AS technician_phone, phone_number AS phone, department AS designation, department AS role_designation, created_at, updated_at`,
      [techName, techEmail, defaultPasswordHash, techDesignation, techPhone]
    );

    return res.status(201).json({
      success: true,
      message: 'Technician created successfully in PostgreSQL.',
      technician: insertRes.rows[0],
    });
  } catch (error) {
    console.error('addTechnician error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error creating technician account.',
    });
  }
};

/**
 * Update an existing Technician in PostgreSQL
 */
const saveTechnician = async (req, res) => {
  try {
    const techId = req.params.id || req.body.id;
    const { name, technician_name, email, technician_email, phone, technician_phone, password, designation, role } = req.body;
    const techName = (technician_name || name || '').trim();
    const techEmail = (technician_email || email || '').trim().toLowerCase();
    const techPhone = (technician_phone || phone || '').trim();
    const techDesignation = (designation || role || 'Auditorium Controller / Technician').trim();

    if (!techId) {
      return res.status(400).json({
        success: false,
        message: 'Technician ID is required for update.',
      });
    }

    if (!techName) {
      return res.status(400).json({
        success: false,
        message: 'Technician Name is required.',
      });
    }

    if (!techEmail || !techEmail.includes('@')) {
      return res.status(400).json({
        success: false,
        message: 'Valid Technician Email is required.',
      });
    }

    if (!techPhone) {
      return res.status(400).json({
        success: false,
        message: 'Technician Phone Number is required.',
      });
    }

    const digitsOnly = techPhone.replace(/\D/g, '');
    if (digitsOnly.length !== 10) {
      return res.status(400).json({
        success: false,
        message: 'Technician Phone Number must be a valid 10-digit phone number.',
      });
    }

    const dupCheck = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2', [techEmail, techId]);
    if (dupCheck.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Another staff member or technician already uses this email address.',
      });
    }

    let updateRes;
    if (password && password.trim()) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password.trim(), salt);
      updateRes = await pool.query(
        `UPDATE users
         SET full_name = $1, email = $2, password_hash = $3, phone_number = $4, department = $5, updated_at = CURRENT_TIMESTAMP
         WHERE id = $6 AND role = 'TECHNICIAN'
         RETURNING id, full_name AS technician_name, full_name AS name, email AS technician_email, email, phone_number AS technician_phone, phone_number AS phone, department AS designation, department AS role_designation, created_at, updated_at`,
        [techName, techEmail, passwordHash, techPhone, techDesignation, techId]
      );
    } else {
      updateRes = await pool.query(
        `UPDATE users
         SET full_name = $1, email = $2, phone_number = $3, department = $4, updated_at = CURRENT_TIMESTAMP
         WHERE id = $5 AND role = 'TECHNICIAN'
         RETURNING id, full_name AS technician_name, full_name AS name, email AS technician_email, email, phone_number AS technician_phone, phone_number AS phone, department AS designation, department AS role_designation, created_at, updated_at`,
        [techName, techEmail, techPhone, techDesignation, techId]
      );
    }

    if (updateRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Technician not found in database.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Technician information updated successfully.',
      technician: updateRes.rows[0],
    });
  } catch (error) {
    console.error('saveTechnician error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error updating technician account.',
    });
  }
};

/**
 * Management accounts: create (addManagement) and update (saveManagement)
 */
function validateManagementInput({ name, email, phone, password }, { requirePassword }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  if (!cleanName) return { error: 'Name is required.' };
  if (!cleanEmail.includes('@')) return { error: 'A valid email is required.' };
  if (cleanPhone && cleanPhone.replace(/\D/g, '').length !== 10) return { error: 'Phone number must have 10 digits.' };
  const pwd = String(password || '').trim();
  if (requirePassword && !pwd) return { error: 'Password is required.' };
  if (pwd && pwd.length < 8) return { error: 'Password must be at least 8 characters.' };
  return { cleanName, cleanEmail, cleanPhone: cleanPhone || null, pwd };
}

const MANAGEMENT_FIELDS = 'id, full_name AS name, email, phone_number AS phone, department';

const addManagement = async (req, res) => {
  try {
    const v = validateManagementInput(req.body, { requirePassword: true });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const dup = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [v.cleanEmail]);
    if (dup.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'An account with this email already exists.' });
    }
    const hash = await bcrypt.hash(v.pwd, await bcrypt.genSalt(10));
    const insert = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, 'MANAGEMENT', 'Management', $4)
       RETURNING ${MANAGEMENT_FIELDS}`,
      [v.cleanName, v.cleanEmail, hash, v.cleanPhone]
    );
    return res.status(201).json({ success: true, message: 'Management account created.', management: insert.rows[0] });
  } catch (error) {
    console.error('addManagement error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error creating management account.' });
  }
};

const saveManagement = async (req, res) => {
  try {
    const id = parseInt(req.body.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'Account id is required.' });
    const v = validateManagementInput(req.body, { requirePassword: false });
    if (v.error) return res.status(400).json({ success: false, message: v.error });
    const dup = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 AND id != $2', [v.cleanEmail, id]);
    if (dup.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'Another account already uses this email.' });
    }
    let result;
    if (v.pwd) {
      const hash = await bcrypt.hash(v.pwd, await bcrypt.genSalt(10));
      result = await pool.query(
        `UPDATE users SET full_name = $1, email = $2, phone_number = $3, password_hash = $4,
           token_version = COALESCE(token_version, 0) + 1, updated_at = NOW()
         WHERE id = $5 AND role = 'MANAGEMENT' RETURNING ${MANAGEMENT_FIELDS}`,
        [v.cleanName, v.cleanEmail, v.cleanPhone, hash, id]
      );
    } else {
      result = await pool.query(
        `UPDATE users SET full_name = $1, email = $2, phone_number = $3, updated_at = NOW()
         WHERE id = $4 AND role = 'MANAGEMENT' RETURNING ${MANAGEMENT_FIELDS}`,
        [v.cleanName, v.cleanEmail, v.cleanPhone, id]
      );
    }
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: 'Management account not found.' });
    return res.status(200).json({ success: true, message: 'Management account updated.', management: result.rows[0] });
  } catch (error) {
    console.error('saveManagement error:', error);
    return res.status(500).json({ success: false, message: 'Internal server error updating management account.' });
  }
};

module.exports = {
  addManagement,
  saveManagement,
  getAllStaff,
  saveHod,
  addDean,
  saveDean,
  addPrincipal,
  savePrincipal,
  addHallAdmin,
  saveHallAdmin,
  getTechnicians,
  addTechnician,
  saveTechnician,
};
