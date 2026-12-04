const nodemailer = require('nodemailer');
const dns = require('dns');

async function testIPv4Mail() {
  const testAccount = await nodemailer.createTestAccount();
  console.log('Created Ethereal Test Account:', testAccount.user);

  // Resolve IPv4 address to prevent Windows DNS ETIMEOUT
  const hostIp = await new Promise((resolve, reject) => {
    dns.lookup('smtp.ethereal.email', { family: 4 }, (err, address) => {
      if (err) reject(err);
      else resolve(address);
    });
  });

  console.log('Using resolved IPv4 host IP:', hostIp);

  const transporter = nodemailer.createTransport({
    host: hostIp,
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
    tls: {
      servername: 'smtp.ethereal.email',
      rejectUnauthorized: false
    }
  });

  const info = await transporter.sendMail({
    from: '"Auditorium System" <no-reply@college.edu>',
    to: 'dean@college.edu',
    subject: 'IPv4 Verification Test',
    html: '<p>Verified email delivery over IPv4 transport.</p>'
  });

  console.log('✅ Email successfully sent via IPv4!');
  console.log('Message ID:', info.messageId);
  console.log('Preview URL:', nodemailer.getTestMessageUrl(info));
}

testIPv4Mail().catch(console.error);
