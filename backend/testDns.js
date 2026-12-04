const dns = require('dns');

dns.lookup('smtp.ethereal.email', { family: 4 }, (err, address, family) => {
  if (err) {
    console.error('DNS Lookup Error:', err);
  } else {
    console.log('✅ Resolved IPv4 Address for smtp.ethereal.email:', address);
  }
});
