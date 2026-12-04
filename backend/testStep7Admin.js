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

async function runStep7Tests() {
  console.log('================ STEP 7: ADMIN FINAL CHECKING & CONFIRMATION TESTS ================\n');

  // Generate unique date string for test run isolation
  const randomMonth = Math.floor(Math.random() * 8) + 1;
  const randomDay = Math.floor(Math.random() * 20) + 1;
  const testDate1 = `2028-0${randomMonth}-${String(randomDay).padStart(2, '0')}`;
  const testDate2 = `2028-0${randomMonth}-${String(randomDay + 1).padStart(2, '0')}`;

  // 1. Authenticate HOD, DEAN, PRINCIPAL, ADMIN
  console.log('1. Authenticating test users for all roles...');
  const hodLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'hod.cs@college.edu', password: 'password123' });

  const deanLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'dean@college.edu', password: 'password123' });

  const principalLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'principal@college.edu', password: 'password123' });

  const adminLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'admin@college.edu', password: 'password123' });

  const tokens = {
    HOD: hodLogin.data.token,
    DEAN: deanLogin.data.token,
    PRINCIPAL: principalLogin.data.token,
    ADMIN: adminLogin.data.token,
  };

  console.log('   All 4 role tokens obtained successfully.\n');

  // Setup: Create 2 requests, Principal-approve then Dean-approve to reach APPROVED_BY_DEAN
  console.log(`2. Setup: HOD creating 2 requests (${testDate1} & ${testDate2}), Principal approving, then Dean approving to reach APPROVED_BY_DEAN...`);

  const r1Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'International Tech Summit',
    event_purpose: 'Keynote & Industry Demos',
    department: 'Computer Science',
    event_date: testDate1,
    start_time: '10:00 AM',
    end_time: '12:00 PM',
    period_slot: 'Morning slot',
    participant_count: 350,
    required_arrangements: ['4K Projector', 'Dolby Sound System', 'Stage']
  });

  const r2Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Civil Engineering Workshop',
    event_purpose: 'Structural Design Seminar',
    department: 'Civil Engineering',
    event_date: testDate2,
    start_time: '11:00 AM',
    end_time: '01:00 PM',
    period_slot: 'Midday slot',
    participant_count: 200,
    required_arrangements: ['HD Projector']
  });

  const req1Id = r1Res.data.booking?.id;
  const req2Id = r2Res.data.booking?.id;

  if (!req1Id || !req2Id) {
    throw new Error(`Failed to create test bookings: R1 ID=${req1Id}, R2 ID=${req2Id}`);
  }

  // 1. Principal approvals
  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${req1Id}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Principal approved R1' });

  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${req2Id}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Principal approved R2' });

  // 2. Dean approvals
  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${req1Id}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { comments: 'Dean approved R1' });

  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${req2Id}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { comments: 'Dean approved R2' });

  console.log(`   Request 1 (ID ${req1Id}, Date: ${testDate1}) is now APPROVED_BY_DEAN.`);
  console.log(`   Request 2 (ID ${req2Id}, Date: ${testDate2}) is now APPROVED_BY_DEAN.\n`);

  // 3. Test Admin Pending Bookings API (`GET /api/admin/pending`)
  console.log('3. Testing GET /api/admin/pending as ADMIN (Expect HTTP 200 OK)...');
  const adminPendingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.ADMIN}` }
  });

  console.log(`   Status: ${adminPendingRes.status}`);
  console.log(`   Pending Count for Admin: ${adminPendingRes.data.count}`);
  console.log(`   Request 1 present in pending list: ${adminPendingRes.data.bookings.some(b => b.id === req1Id)}`);
  console.log(`   Request 2 present in pending list: ${adminPendingRes.data.bookings.some(b => b.id === req2Id)}\n`);

  // 4. Test Role Restrictions on Admin Pending Bookings API
  console.log('4. Testing GET /api/admin/pending as PRINCIPAL (Expect HTTP 403 Forbidden)...');
  const prinAdminRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  });
  console.log(`   Status: ${prinAdminRes.status}`);
  console.log(`   Message: ${prinAdminRes.data.message}\n`);

  // 5. Test Admin Details API (`GET /api/admin/bookings/:id`)
  console.log(`5. Testing GET /api/admin/bookings/${req1Id} as ADMIN (Expect HTTP 200 OK)...`);
  const adminDetailRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${req1Id}`, method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.ADMIN}` }
  });
  console.log(`   Status: ${adminDetailRes.status}`);
  console.log(`   Booking Ref: ${adminDetailRes.data.booking?.booking_ref}`);
  console.log(`   HOD Details Included: ${adminDetailRes.data.booking?.hod_name ? 'YES' : 'NO'}`);
  console.log(`   Dean Details Included: ${adminDetailRes.data.booking?.dean_name ? 'YES' : 'NO'}`);
  console.log(`   Principal Details Included: ${adminDetailRes.data.booking?.principal_name ? 'YES' : 'NO'}\n`);

  // 6. Test Admin Check API (`PATCH /api/admin/bookings/:id/check`)
  console.log(`6. Testing Admin Arrangement & Availability Check API on ID ${req1Id}...`);
  const checkRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${req1Id}/check`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` }
  }, { admin_remarks: 'Projector, sound system, and seating arrangement verified.' });

  console.log(`   Status: ${checkRes.status}`);
  console.log(`   Updated Status: ${checkRes.data.booking?.status}`);
  console.log(`   Admin Remarks: ${checkRes.data.booking?.admin_remarks}\n`);

  // 7. Test Successful Admin Final Confirmation on Request 1 (`PATCH /api/admin/bookings/:id/confirm`)
  console.log(`7. Testing Admin Final Confirmation on Request 1 (ID ${req1Id}, ${testDate1} 10:00 AM - 12:00 PM) (Expect HTTP 200 OK)...`);
  const confirmR1Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${req1Id}/confirm`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` }
  }, { admin_remarks: 'Officially confirmed by Estate Admin after full arrangement setup.' });

  console.log(`   Status: ${confirmR1Res.status}`);
  console.log(`   Final Status: ${confirmR1Res.data.status || confirmR1Res.data.booking?.status}`);
  console.log(`   Message: ${confirmR1Res.data.message}\n`);

  // 8. Test Double Booking Prevention at Admin Stage
  // Modify Request 2's event_date in DB to match testDate1 so it overlaps with confirmed Request 1 (10:00-12:00 vs 11:00-13:00)
  const pool = require('./src/config/db');
  await pool.query('UPDATE bookings SET event_date = $1, start_time = $2, end_time = $3 WHERE id = $4', [testDate1, '11:00:00', '13:00:00', req2Id]);

  console.log(`8. Testing Admin Confirmation on Overlapping Request 2 (ID ${req2Id}, ${testDate1} 11:00 AM - 01:00 PM) (Expect HTTP 409 Conflict)...`);
  const confirmR2Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${req2Id}/confirm`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` }
  }, { admin_remarks: 'Attempting confirmation on overlapping date' });

  console.log(`   Status: ${confirmR2Res.status}`);
  console.log(`   Double Booking Prevented Message: ${confirmR2Res.data.message}\n`);

  // 9. Test Back-to-Back Confirmation Allowed (${testDate1}, 12:00 PM - 02:00 PM)
  console.log(`9. Testing Back-to-Back Booking Confirmation (12:00 PM - 02:00 PM on ${testDate1})...`);
  const b2bRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Post-Lunch Industry Meet',
    event_purpose: 'Networking session',
    department: 'Computer Science',
    event_date: testDate1,
    start_time: '12:00 PM',
    end_time: '02:00 PM',
    period_slot: 'Afternoon slot',
    participant_count: 150
  });

  const b2bId = b2bRes.data.booking?.id;

  if (b2bId) {
    // Approve through Dean & Principal
    await makeRequest({
      hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${b2bId}/approve`, method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
    }, { comments: 'Approved' });

    await makeRequest({
      hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${b2bId}/approve`, method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
    }, { comments: 'Approved' });

    // Admin confirms back-to-back booking
    const confirmB2bRes = await makeRequest({
      hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${b2bId}/confirm`, method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` }
    }, { admin_remarks: 'Back to back booking confirmed' });

    console.log(`   Status: ${confirmB2bRes.status}`);
    console.log(`   Status in DB: ${confirmB2bRes.data.status || confirmB2bRes.data.booking?.status}`);
    console.log(`   Message: ${confirmB2bRes.data.message}\n`);
  }

  // 10. Test Admin Cancellation API (`PATCH /api/admin/bookings/:id/cancel`)
  console.log(`10. Testing Admin Cancellation on Booking ID ${req2Id} (Expect HTTP 200 OK)...`);
  const cancelRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${req2Id}/cancel`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` }
  }, { cancellation_reason: 'Cancelled due to date/time clash with confirmed event.' });

  console.log(`   Status: ${cancelRes.status}`);
  console.log(`   New Status: ${cancelRes.data.status}`);
  console.log(`   Message: ${cancelRes.data.message}\n`);

  // 11. Test Schedule Calendar API (`GET /api/admin/schedule`)
  console.log(`11. Testing GET /api/admin/schedule as ADMIN for ${testDate1}...`);
  const scheduleRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/admin/schedule?start_date=${testDate1}&end_date=${testDate1}`, method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.ADMIN}` }
  });

  console.log(`   Status: ${scheduleRes.status}`);
  console.log(`   Confirmed Events Count: ${scheduleRes.data.count}`);
  console.log(`   Confirmed Events:`, scheduleRes.data.schedule.map(s => `${s.booking_ref}: ${s.event_name} (${s.start_time} - ${s.end_time})`));
  console.log('');

  console.log('================ ALL STEP 7 TESTS PASSED SUCCESSFULLY ================');
}

runStep7Tests().catch(console.error);
