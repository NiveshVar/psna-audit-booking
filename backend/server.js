// PSNA Auditorium Booking - backend entry point
const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const authRoutes = require('./src/routes/authRoutes');
const auditoriumRoutes = require('./src/routes/auditoriumRoutes');
const bookingRoutes = require('./src/routes/bookingRoutes');
const deanRoutes = require('./src/routes/deanRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const staffRoutes = require('./src/routes/staffRoutes');
const superHeadRoutes = require('./src/routes/superHeadRoutes');
const notificationRoutes = require('./src/routes/notificationRoutes');
const pushRoutes = require('./src/routes/pushRoutes');
const reportRoutes = require('./src/routes/reportRoutes');
const technicianRoutes = require('./src/routes/technicianRoutes');
const oversightRoutes = require('./src/routes/oversightRoutes');
const publicRoutes = require('./src/routes/publicRoutes');
const exportRoutes = require('./src/routes/exportRoutes');
const backupRoutes = require('./src/routes/backupRoutes');
const { startPushOutboxWorker, noteActivity } = require('./src/services/pushService');
const { createCorsOptions, assertSecurityConfig } = require('./src/config/security');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
assertSecurityConfig();

// Security Response Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Enable Strict CORS Policy
app.use(cors(createCorsOptions()));

// Body Parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve Uploaded Event Posters Statically
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Real use of the app keeps the notification retry worker running; uptime pings to
// /api/health do not, so the database can sleep when nobody is using the app
app.use('/api', (req, res, next) => {
  if (req.path !== '/health') noteActivity();
  next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/auditoriums', auditoriumRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/dean', deanRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/super-head', superHeadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/technician', technicianRoutes);
app.use('/api/oversight', oversightRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api/backup', backupRoutes);

// Health Check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Auditorium Booking System Backend API is running smoothly.',
    timestamp: new Date().toISOString(),
  });
});

// Serve the built frontend from the same address (one service for hosting)
const fs = require('fs');
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(
    express.static(frontendDist, {
      index: false,
      setHeaders(res, filePath) {
        const name = path.basename(filePath);
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (name === 'sw.js' || name.endsWith('.html') || name.endsWith('.webmanifest')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  // Page routes (/login, /booking, ...) all load the app shell
  app.get(/^(?!\/api\/|\/uploads\/).*/, (req, res, next) => {
    if (!req.accepts('html')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 404 Handler
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `API Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

const autoMigrate = require('./src/db/autoMigrate');
const emailTransporter = require('./src/config/email');

// Start Server
if (process.env.NODE_ENV !== 'test') {
  autoMigrate().then(() => {
    startPushOutboxWorker(15000);
    app.listen(PORT, () => {
      console.log(`==================================================`);
      console.log(`🚀 Auditorium Booking Backend running on port ${PORT}`);
      console.log(`🌐 Health check: http://localhost:${PORT}/api/health`);
      
      const cfg = emailTransporter.getSanitizedConfigInfo();
      if (cfg.isPlaceholder) {
        console.log(`📧 [Email Status] Mode: Ethereal Simulation (Placeholder credentials in .env)`);
        console.log(`   NOTE: Real email delivery requires valid SMTP_USER/PASS in backend/.env.`);
      } else {
        console.log(`📧 [Email Status] Configured SMTP: ${cfg.host}:${cfg.port} (User: ${cfg.user})`);
        emailTransporter.verify().then(() => {
          console.log(`✅ [Email Status] SMTP connection ready and authenticated successfully.`);
        }).catch(err => {
          console.warn(`⚠️ [Email Status] SMTP Verification Warning: ${err.diagnosticMessage || err.message}`);
        });
      }
      console.log(`==================================================`);
    });
  }).catch((err) => {
    console.error('Failed to run database auto-migration:', err);
    app.listen(PORT, () => {
      console.log(`🚀 Auditorium Booking Backend running on port ${PORT} (without migration)`);
    });
  });
}

// Backend server entrypoint
module.exports = app;
