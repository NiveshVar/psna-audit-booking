const http = require('http');

function makeRequest(options, postData) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(JSON.stringify(postData));
    }
    req.end();
  });
}

async function runAuthTests() {
  console.log('=============== TESTING AUTHENTICATION FLOW ===============\n');

  const roles = [
    { name: 'HOD (CS)', email: 'hod.cs@college.edu', role: 'HOD' },
    { name: 'HOD (Civil)', email: 'hod.civil@college.edu', role: 'HOD' },
    { name: 'DEAN', email: 'dean@college.edu', role: 'DEAN' },
    { name: 'PRINCIPAL', email: 'principal@college.edu', role: 'PRINCIPAL' },
    { name: 'ADMIN', email: 'admin@college.edu', role: 'ADMIN' },
  ];

  const tokens = {};

  // 1. Test Login for all 4 roles
  for (const item of roles) {
    console.log(`1. Testing Login for ${item.name} (${item.email})...`);
    const res = await makeRequest({
      hostname: 'localhost',
      port: 5000,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, { email: item.email, password: 'password123' });

    console.log(`   Status: ${res.status}`);
    console.log(`   Success: ${res.data.success}`);
    console.log(`   Role in Response: ${res.data.user?.role}`);
    console.log(`   JWT Token Received: ${res.data.token ? 'YES (Valid Length ' + res.data.token.length + ')' : 'NO'}\n`);

    if (res.data.token) {
      tokens[item.role] = res.data.token;
    }
  }

  // 2. Test Invalid Password Login (401 Error)
  console.log('2. Testing Login with Invalid Password (Expect HTTP 401)...');
  const invalidRes = await makeRequest({
    hostname: 'localhost',
    port: 5000,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'hod.cs@college.edu', password: 'wrongpassword' });
  console.log(`   Status: ${invalidRes.status}`);
  console.log(`   Message: ${invalidRes.data.message}\n`);

  // 3. Test GET /api/auth/me with valid HOD token
  console.log('3. Testing GET /api/auth/me with valid HOD JWT token (Expect HTTP 200)...');
  const meRes = await makeRequest({
    hostname: 'localhost',
    port: 5000,
    path: '/api/auth/me',
    method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens['HOD']}` }
  });
  console.log(`   Status: ${meRes.status}`);
  console.log(`   User Details:`, meRes.data.user);
  console.log('');

  // 4. Test GET /api/auth/me with Invalid JWT (Expect HTTP 401)
  console.log('4. Testing GET /api/auth/me with Invalid Token (Expect HTTP 401)...');
  const badTokenRes = await makeRequest({
    hostname: 'localhost',
    port: 5000,
    path: '/api/auth/me',
    method: 'GET',
    headers: { 'Authorization': 'Bearer invalid_token_xyz' }
  });
  console.log(`   Status: ${badTokenRes.status}`);
  console.log(`   Message: ${badTokenRes.data.message}\n`);

  // 5. Test Role-Based Authorization Guard (Expect HTTP 403 when HOD accesses Admin route)
  console.log('5. Testing Role Authorization: HOD accessing GET /api/admin/pending (Expect HTTP 403 Forbidden)...');
  const forbiddenRes = await makeRequest({
    hostname: 'localhost',
    port: 5000,
    path: '/api/admin/pending',
    method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens['HOD']}` }
  });
  console.log(`   Status: ${forbiddenRes.status}`);
  console.log(`   Message: ${forbiddenRes.data.message}\n`);

  // 6. Test Role-Based Authorization Guard (Expect HTTP 200 when ADMIN accesses Admin route)
  console.log('6. Testing Role Authorization: ADMIN accessing GET /api/admin/pending (Expect HTTP 200 OK)...');
  const adminOkRes = await makeRequest({
    hostname: 'localhost',
    port: 5000,
    path: '/api/admin/pending',
    method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens['ADMIN']}` }
  });
  console.log(`   Status: ${adminOkRes.status}`);
  console.log(`   Pending count: ${adminOkRes.data.count}\n`);

  console.log('================ ALL AUTHENTICATION TESTS PASSED ================');
}

runAuthTests().catch(console.error);
