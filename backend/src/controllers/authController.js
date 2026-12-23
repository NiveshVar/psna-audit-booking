const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../config/security');
const { formatDepartmentHodLabel } = require('../utils/hodLabel');
const { notifyPasswordResetOtp } = require('../services/emailService');
require('dotenv').config();

function hashResetOtp(userId, otp) {
  return crypto
    .createHash('sha256')
    .update(`${userId}:${String(otp).trim()}:${getJwtSecret()}`)
    .digest('hex');
}

const register = async (req, res) => {
  try {
    const { full_name, email, password, role, department, phone_number } = req.body;

    if (!email || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, password, and role.',
      });
    }

    const normalizedRole = normalizeRole(role);
    const validRoles = ['HOD', 'DEAN', 'PRINCIPAL', 'ADMIN', 'TECHNICIAN', 'MANAGEMENT'];
    if (!normalizedRole || !validRoles.includes(normalizedRole)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Allowed roles: ${validRoles.join(', ')}`,
      });
    }

    const resolvedFullName =
      normalizedRole === 'HOD'
        ? formatDepartmentHodLabel(department)
        : String(full_name || '').trim();

    if (!resolvedFullName) {
      return res.status(400).json({
        success: false,
        message: normalizedRole === 'HOD'
          ? 'Please provide department for HOD registration.'
          : 'Please provide full_name, email, password, and role.',
      });
    }

    // Check if email already exists
    const userExist = await pool.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    if (userExist.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email address already exists.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const newUser = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, department, phone_number)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, full_name, email, role, department, phone_number, created_at`,
      [resolvedFullName, email.toLowerCase().trim(), password_hash, normalizedRole, department || null, phone_number || null]
    );

    return res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      user: newUser.rows[0],
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during user registration.',
    });
  }
};

function normalizeRole(r) {
  if (!r) return null;
  const upper = String(r).toUpperCase().trim();
  if (
    upper === 'HALL_ADMIN' ||
    upper === 'HALLADMIN' ||
    upper === 'HALL ADMIN' ||
    upper === 'AUDITORIUM_HEAD' ||
    upper === 'AUDITORIUM HEAD' ||
    upper === 'ADMIN'
  ) {
    return 'ADMIN';
  }
  if (
    upper === 'SUPER_HEAD' ||
    upper === 'SUPERHEAD' ||
    upper === 'SUPER HEAD'
  ) {
    return 'SUPER_HEAD';
  }
  if (upper === 'TECHNICIAN' || upper === 'TECH') {
    return 'TECHNICIAN';
  }
  return upper;
}

function getRoleDisplayName(r) {
  if (!r) return '';
  const upper = String(r).toUpperCase().trim();
  if (
    upper === 'HALL_ADMIN' ||
    upper === 'HALLADMIN' ||
    upper === 'HALL ADMIN' ||
    upper === 'AUDITORIUM_HEAD' ||
    upper === 'AUDITORIUM HEAD' ||
    upper === 'ADMIN'
  ) {
    return 'Hall Admin';
  }
  if (upper === 'DEAN') return 'Dean';
  if (upper === 'PRINCIPAL') return 'Principal';
  if (upper === 'HOD') return 'HOD';
  if (upper === 'SUPER_HEAD' || upper === 'SUPERHEAD' || upper === 'SUPER HEAD') return 'Super Head';
  if (upper === 'TECHNICIAN' || upper === 'TECH') return 'Technician';
  return r;
}

const login = async (req, res) => {
  try {
    const { email, username, password, role, expectedRole, portalRole } = req.body;
    const identifier = (email || username || '').trim();
    const rawRequestedRole = role || expectedRole || portalRole;
    const requestedRole = normalizeRole(rawRequestedRole);

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email/username and password.',
      });
    }

    // Exact email match only (no username shortcuts)
    const userRes = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [identifier]);
    if (userRes.rows.length === 0) {
      const displayRole = rawRequestedRole ? `${getRoleDisplayName(rawRequestedRole)} ` : '';
      return res.status(401).json({
        success: false,
        message: `Invalid credentials for ${displayRole}login.`,
      });
    }

    const user = userRes.rows[0];

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      const displayRole = rawRequestedRole ? `${getRoleDisplayName(rawRequestedRole)} ` : '';
      return res.status(401).json({
        success: false,
        message: `Invalid credentials for ${displayRole}login.`,
      });
    }

    // Strict Backend Role Check against PostgreSQL
    if (requestedRole) {
      const userDbRole = normalizeRole(user.role);
      if (userDbRole !== requestedRole) {
        const expectedDisplay = getRoleDisplayName(rawRequestedRole);
        return res.status(401).json({
          success: false,
          message: `Invalid credentials for ${expectedDisplay} login.`,
        });
      }
    }

    const resolvedFullName =
      String(user.role || '').toUpperCase() === 'HOD'
        ? formatDepartmentHodLabel(user.department)
        : user.full_name;

    const payload = {
      userId: user.id,
      full_name: resolvedFullName,
      email: user.email,
      role: user.role,
      department: user.department,
      tv: Number(user.token_version ?? 0),
    };

    const token = jwt.sign(
      payload,
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        full_name: resolvedFullName,
        email: user.email,
        role: user.role,
        department: user.department,
        phone_number: user.phone_number,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during login.',
    });
  }
};

const getMe = async (req, res) => {
  try {
    const userRes = await pool.query(
      'SELECT id, full_name, email, role, department, phone_number, created_at FROM users WHERE id = $1',
      [req.user.userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User profile not found.',
      });
    }

    const row = userRes.rows[0];
    if (String(row.role || '').toUpperCase() === 'HOD') {
      row.full_name = formatDepartmentHodLabel(row.department);
    }

    return res.status(200).json({
      success: true,
      user: row,
    });
  } catch (error) {
    console.error('getMe error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error fetching user profile.',
    });
  }
};

const updateProfile = async (req, res) => {
  const client = await pool.connect();
  try {
    const userId = req.user.userId;
    const rawEmail = req.body?.email;
    const rawPhone = req.body?.phone_number !== undefined ? req.body.phone_number : req.body?.phone;

    const currentRes = await client.query(
      'SELECT id, full_name, email, role, department, phone_number FROM users WHERE id = $1',
      [userId]
    );
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const current = currentRes.rows[0];
    const nextEmail = rawEmail !== undefined ? String(rawEmail).trim().toLowerCase() : current.email;
    if (!nextEmail || !nextEmail.includes('@')) {
      return res.status(400).json({ success: false, message: 'Please provide a valid institutional email address.' });
    }

    const nextPhone = rawPhone !== undefined ? (String(rawPhone).trim() || null) : current.phone_number;

    const duplicate = await client.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2',
      [nextEmail, userId]
    );
    if (duplicate.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Another account already uses this email address.',
      });
    }

    await client.query('BEGIN');

    const isHod = String(current.role || '').toUpperCase() === 'HOD';
    const nextFullName = isHod ? formatDepartmentHodLabel(current.department) : current.full_name;

    const updatedRes = await client.query(
      `UPDATE users
       SET email = $1, phone_number = $2, full_name = $3, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING id, full_name, email, role, department, phone_number, COALESCE(token_version, 0) AS token_version`,
      [nextEmail, nextPhone, nextFullName, userId]
    );
    const updatedUser = updatedRes.rows[0];

    if (isHod && (current.department || current.email)) {
      await client.query(
        `UPDATE departments
         SET hod_name = $1,
             hod_email = $2,
             phone = $3,
             updated_at = CURRENT_TIMESTAMP
         WHERE LOWER(hod_email) = LOWER($4)
            OR ($5::text IS NOT NULL AND LOWER(name) = LOWER($5))`,
        [nextFullName, nextEmail, nextPhone, current.email, current.department || null]
      );
    }

    await client.query('COMMIT');

    const payload = {
      userId: updatedUser.id,
      full_name: updatedUser.full_name,
      email: updatedUser.email,
      role: updatedUser.role,
      department: updatedUser.department,
      tv: Number(updatedUser.token_version ?? 0),
    };

    const token = jwt.sign(
      payload,
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Account details updated successfully.',
      token,
      user: updatedUser,
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('updateProfile error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error updating account details.',
    });
  } finally {
    client.release();
  }
};

const changePassword = async (req, res) => {
  try {
    const userId = req.user.userId;
    const currentPassword = String(req.body?.current_password ?? req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.new_password ?? req.body?.newPassword ?? '').trim();

    if (!currentPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password is required.',
      });
    }
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.',
      });
    }

    const userRes = await pool.query(
      'SELECT id, password_hash FROM users WHERE id = $1',
      [userId]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, userRes.rows[0].password_hash);
    if (!isMatch) {
      // 400, not 401: a mistyped current password must not end the signed-in session
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const nextHash = await bcrypt.hash(newPassword, salt);
    const bumpedRes = await pool.query(
      `UPDATE users
       SET password_hash = $1,
           token_version = COALESCE(token_version, 0) + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, full_name, email, role, department, COALESCE(token_version, 0) AS token_version`,
      [nextHash, userId]
    );
    const updated = bumpedRes.rows[0];
    const resolvedFullName =
      String(updated.role || '').toUpperCase() === 'HOD'
        ? formatDepartmentHodLabel(updated.department)
        : updated.full_name;
    const freshToken = jwt.sign(
      {
        userId: updated.id,
        full_name: resolvedFullName,
        email: updated.email,
        role: updated.role,
        department: updated.department,
        tv: Number(updated.token_version ?? 0),
      },
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '30d' }
    );

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
      token: freshToken,
    });
  } catch (error) {
    console.error('changePassword error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error changing password.',
    });
  }
};

const forgotPassword = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid institutional email address.',
      });
    }

    const genericSuccess = {
      success: true,
      message: 'If an account matches that email address, a 6-digit verification code has been sent (valid for 15 minutes).',
    };

    const userRes = await pool.query(
      'SELECT id, full_name, email, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email]
    );

    if (userRes.rows.length === 0) {
      return res.status(200).json(genericSuccess);
    }

    const user = userRes.rows[0];
    const otp = String(crypto.randomInt(100000, 1000000));
    const hashedOtp = hashResetOtp(user.id, otp);

    await pool.query(
      `UPDATE users
       SET reset_token = $1,
           reset_token_expires = NOW() + INTERVAL '15 minutes',
           reset_attempts = 0,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [hashedOtp, user.id]
    );

    notifyPasswordResetOtp(user, otp).catch((err) => {
      console.warn('⚠️ Password reset email warning:', err.message);
    });

    return res.status(200).json(genericSuccess);
  } catch (error) {
    console.error('forgotPassword error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error initiating password reset.',
    });
  }
};

const resetPassword = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || req.body?.code || '').trim();
    const newPassword = String(req.body?.new_password ?? req.body?.newPassword ?? '').trim();

    if (!email || !email.includes('@') || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'Valid institutional email and 6-digit verification code are required.',
      });
    }

    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.',
      });
    }

    const userRes = await pool.query(
      `SELECT id, reset_token, reset_token_expires, COALESCE(reset_attempts, 0) AS reset_attempts
       FROM users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email]
    );

    if (userRes.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code.',
      });
    }

    const user = userRes.rows[0];
    if (!user.reset_token || !user.reset_token_expires || new Date(user.reset_token_expires).getTime() <= Date.now()) {
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired or is invalid. Please request a new one.',
      });
    }

    if (user.reset_attempts >= 5) {
      await pool.query(
        'UPDATE users SET reset_token = NULL, reset_token_expires = NULL WHERE id = $1',
        [user.id]
      );
      return res.status(429).json({
        success: false,
        message: 'Too many incorrect verification attempts. Please request a fresh code.',
      });
    }

    const expectedBuf = Buffer.from(String(user.reset_token), 'hex');
    const providedBuf = Buffer.from(hashResetOtp(user.id, otp), 'hex');
    const isValid =
      expectedBuf.length === providedBuf.length &&
      expectedBuf.length > 0 &&
      crypto.timingSafeEqual(expectedBuf, providedBuf);

    if (!isValid) {
      await pool.query(
        'UPDATE users SET reset_attempts = COALESCE(reset_attempts, 0) + 1 WHERE id = $1',
        [user.id]
      );
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code.',
      });
    }

    const salt = await bcrypt.genSalt(10);
    const nextHash = await bcrypt.hash(newPassword, salt);

    await pool.query(
      `UPDATE users
       SET password_hash = $1,
           reset_token = NULL,
           reset_token_expires = NULL,
           reset_attempts = 0,
           token_version = COALESCE(token_version, 0) + 1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [nextHash, user.id]
    );

    return res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. You can now log in with your new password.',
    });
  } catch (error) {
    console.error('resetPassword error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error resetting password.',
    });
  }
};

module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  getMe,
  updateProfile,
  changePassword,
};
