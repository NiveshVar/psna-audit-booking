const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../config/security');
require('dotenv').config();

// Sliding sessions: a signed-in user who keeps using the app is renewed automatically, so they only
// have to sign in again after JWT_EXPIRES_IN (default 30 days) without any activity.
const SESSION_LENGTH = process.env.JWT_EXPIRES_IN || '30d';
const RENEW_AFTER_SECONDS = 24 * 60 * 60; // renew at most once a day

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. Authorization token missing or malformed.',
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    const userRes = await pool.query(
      'SELECT id, full_name, email, role, department, COALESCE(token_version, 0) AS token_version FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Session invalid: account no longer exists.',
      });
    }

    const dbUser = userRes.rows[0];
    if (Number(decoded.tv ?? 0) !== Number(dbUser.token_version ?? 0)) {
      return res.status(401).json({
        success: false,
        message: 'Session expired because your password was changed. Please sign in again.',
      });
    }

    req.user = {
      userId: dbUser.id,
      full_name: dbUser.full_name,
      email: dbUser.email,
      role: dbUser.role,
      department: dbUser.department,
      tv: Number(dbUser.token_version ?? 0),
    };

    const issuedAt = Number(decoded.iat || 0);
    if (issuedAt && Math.floor(Date.now() / 1000) - issuedAt > RENEW_AFTER_SECONDS) {
      const renewed = jwt.sign(
        {
          userId: dbUser.id,
          full_name: dbUser.full_name,
          email: dbUser.email,
          role: dbUser.role,
          department: dbUser.department,
          tv: Number(dbUser.token_version ?? 0),
        },
        getJwtSecret(),
        { expiresIn: SESSION_LENGTH }
      );
      res.setHeader('X-Refreshed-Token', renewed);
    }
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authorization token.',
    });
  }
};

module.exports = { verifyToken };
