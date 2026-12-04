const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../config/security');
require('dotenv').config();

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
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authorization token.',
    });
  }
};

module.exports = { verifyToken };
