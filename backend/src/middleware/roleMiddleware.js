const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden. Action requires one of the following roles: [${allowedRoles.join(', ')}]. Yours: ${req.user.role}`,
      });
    }

    next();
  };
};

module.exports = { requireRole };
