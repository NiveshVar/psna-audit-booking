const nodemailer = require('nodemailer');
const dns = require('dns');
require('dotenv').config();

let activeTransporter = null;
let testAccountPromise = null;

// Resolve hostname to IPv4 address as fallback to prevent Windows DNS IPv6 ETIMEOUT issues
function resolveIPv4(host) {
  return new Promise((resolve) => {
    if (!host || /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
      return resolve(host);
    }
    dns.lookup(host, { family: 4 }, (err, address) => {
      if (err || !address) {
        resolve(host); // Fallback to raw hostname if lookup fails
      } else {
        resolve(address);
      }
    });
  });
}

function isPlaceholderConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();

  return !user || !pass || user === 'test@ethereal.email' || pass === 'testpass';
}

function getSanitizedConfigInfo() {
  const user = (process.env.SMTP_USER || '').trim();
  const host = (process.env.SMTP_HOST || 'smtp.ethereal.email').trim();
  const port = parseInt(process.env.SMTP_PORT || (process.env.SMTP_SECURE === 'true' ? '465' : '587'), 10);
  const secure = process.env.SMTP_SECURE !== undefined
    ? (process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1')
    : port === 465;

  return {
    isPlaceholder: isPlaceholderConfig(),
    host,
    port,
    secure,
    user: user ? user.replace(/^(.)(.*)(@.*)$/, (m, c1, mid, domain) => `${c1}***${domain}`) : '(not configured)',
    hasPass: !!(process.env.SMTP_PASS && process.env.SMTP_PASS.trim()),
  };
}

async function getTransporter() {
  if (activeTransporter) {
    return activeTransporter;
  }

  if (isPlaceholderConfig()) {
    if (!testAccountPromise) {
      console.warn('⚠️ [Email System] Running with placeholder/dummy SMTP credentials. Generating Ethereal Test Account...');
      console.warn('⚠️ [Email System] NOTE: Ethereal test emails are simulated and will NOT be delivered to real recipient inboxes.');
      console.warn('⚠️ [Email System] To send real emails, configure valid SMTP_USER and SMTP_PASS in backend/.env.');

      testAccountPromise = nodemailer.createTestAccount().then(async (testAccount) => {
        console.log(`✅ [Email System] Ethereal Test Account Created: ${testAccount.user}`);
        const resolvedHostIp = await resolveIPv4(testAccount.smtp.host);

        activeTransporter = nodemailer.createTransport({
          host: resolvedHostIp,
          port: testAccount.smtp.port,
          secure: testAccount.smtp.secure,
          family: 4,
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
          auth: {
            user: testAccount.user,
            pass: testAccount.pass,
          },
          tls: {
            servername: testAccount.smtp.host
          }
        });
        return activeTransporter;
      }).catch((err) => {
        console.error('❌ [Email System] Failed to create dynamic Ethereal test account:', err.message);
        testAccountPromise = null;
        throw err;
      });
    }
    return await testAccountPromise;
  }

  // Real SMTP Configuration from environment variables
  const targetHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const rawPort = process.env.SMTP_PORT;
  const port = parseInt(rawPort || (process.env.SMTP_SECURE === 'true' ? '465' : '587'), 10);

  // Auto-detect secure mode: true for port 465, false for 587, unless explicitly set
  let secure = port === 465;
  if (process.env.SMTP_SECURE !== undefined) {
    secure = process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1';
  }

  // Clean password (Google App Passwords may have spaces like "abcd efgh ijkl mnop")
  const rawPass = process.env.SMTP_PASS || '';
  const cleanPass = rawPass.trim().replace(/\s+/g, '');
  const cleanUser = (process.env.SMTP_USER || '').trim();

  const transportConfig = {
    host: targetHost,
    port: port,
    secure: secure,
    family: 4, // Force IPv4 to avoid Windows IPv6 DNS ETIMEOUT
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: cleanUser,
      pass: cleanPass,
    },
    tls: {
      servername: targetHost
    }
  };

  // If service is explicitly defined (e.g. SMTP_SERVICE=gmail)
  if (process.env.SMTP_SERVICE) {
    transportConfig.service = process.env.SMTP_SERVICE.trim().toLowerCase();
  }

  activeTransporter = nodemailer.createTransport(transportConfig);
  return activeTransporter;
}

function formatDiagnosticError(err) {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = process.env.SMTP_PORT || '465';

  if (err.code === 'EAUTH' || (err.message && err.message.includes('Username and Password not accepted'))) {
    return `SMTP Authentication Failed (EAUTH). If using Gmail, standard account passwords are NOT accepted. You must generate and configure a 16-character Google App Password (https://myaccount.google.com/apppasswords) with 2-Step Verification enabled.`;
  }
  if (err.code === 'ESOCKET' || err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET') {
    return `SMTP Connection Failed (${err.code}) connecting to ${host}:${port}. Verify your internet connection, firewall settings, and ensure SMTP_PORT (${port}) and SMTP_SECURE match your email provider.`;
  }
  if (err.code === 'EENVELOPE') {
    return `SMTP Envelope Error: One or more recipient email addresses are invalid or rejected by the server.`;
  }
  return err.message || 'Unknown SMTP error';
}

const transporterWrapper = {
  async sendMail(mailOptions) {
    try {
      const transporter = await getTransporter();
      const info = await transporter.sendMail(mailOptions);
      const previewUrl = nodemailer.getTestMessageUrl(info);
      if (previewUrl) {
        console.log(`🔗 [Ethereal Preview URL] (Simulated Delivery): ${previewUrl}`);
      }
      return info;
    } catch (error) {
      const diagnostic = formatDiagnosticError(error);
      console.error(`❌ [Email Delivery Failure] To: ${mailOptions.to} | Subject: "${mailOptions.subject}" | Cause: ${diagnostic}`);
      error.diagnosticMessage = diagnostic;
      throw error;
    }
  },

  async verify() {
    try {
      const transporter = await getTransporter();
      const result = await transporter.verify();
      return result;
    } catch (error) {
      const diagnostic = formatDiagnosticError(error);
      console.error(`❌ [Email Configuration Verification Failed] ${diagnostic}`);
      error.diagnosticMessage = diagnostic;
      throw error;
    }
  },

  getSanitizedConfigInfo,
  isPlaceholderConfig,
};

module.exports = transporterWrapper;

