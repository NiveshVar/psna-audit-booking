const nodemailer = require('nodemailer');

async function testEthereal() {
  console.log('Testing Ethereal account creation...');
  const testAccount = await nodemailer.createTestAccount();
  console.log('Test Account Created:');
  console.log('User:', testAccount.user);
  console.log('Host:', testAccount.smtp.host);
  console.log('Port:', testAccount.smtp.port);

  const transporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });

  const info = await transporter.sendMail({
    from: '"Auditorium System" <no-reply@college.edu>',
    to: 'dean@college.edu',
    subject: 'Test Email Verification',
    html: '<p>This is a test email sent via Ethereal Email.</p>',
  });

  console.log('✅ Email sent successfully!');
  console.log('Message ID:', info.messageId);
  console.log('Preview URL:', nodemailer.getTestMessageUrl(info));
}

testEthereal().catch(err => {
  console.error('❌ Test failed:', err);
});
