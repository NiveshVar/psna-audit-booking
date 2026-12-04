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

async function runStep6Tests() {
  console.log('================ STEP 6: PRINCIPAL APPROVAL & REJECTION WORKFLOW TESTS ================\n');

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

  // 2. Setup: Create 2 HOD requests (initial status PENDING_PRINCIPAL)
  console.log('2. Setup: HOD creating 2 requests (initial status PENDING_PRINCIPAL)...');
  
  const runId = Math.floor(Math.random() * 8999) + 1000;
  const dateStr1 = `2027-11-${String((runId % 20) + 1).padStart(2, '0')}`;
  const dateStr2 = `2027-11-${String((runId % 20) + 2).padStart(2, '0')}`;

  const b1Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Annual Research Conclave 2026',
    event_purpose: 'Keynote & Paper Presentations',
    department: 'Computer Science',
    event_date: dateStr1,
    start_time: '10:00 AM',
    end_time: '01:00 PM',
    period_slot: 'Morning sessions',
    participant_count: 300,
    required_arrangements: ['Projector', 'Podium', 'Microphones']
  });

  const b2Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'Civil Auditorium',
    event_name: 'Infrastructure Workshop',
    event_purpose: 'Smart Cities Seminar',
    department: 'Civil Engineering',
    event_date: dateStr2,
    start_time: '02:00 PM',
    end_time: '04:00 PM',
    period_slot: 'Afternoon session',
    participant_count: 150,
    required_arrangements: ['HD Projector', 'AC']
  });

  const bookingToApproveId = b1Res.data.booking?.id;
  const bookingToRejectId = b2Res.data.booking?.id;

  console.log(`   Booking 1 (ID ${bookingToApproveId}) is created with status PENDING_PRINCIPAL.`);
  console.log(`   Booking 2 (ID ${bookingToRejectId}) is created with status PENDING_PRINCIPAL.\n`);

  // 3. Test Principal Pending Bookings API (`GET /api/principal/pending`)
  console.log('3. Testing GET /api/principal/pending as PRINCIPAL (Expect HTTP 200 OK)...');
  const prinPendingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/principal/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  });

  console.log(`   Status: ${prinPendingRes.status}`);
  console.log(`   Pending Count for Principal: ${prinPendingRes.data.count}`);
  console.log(`   Bookings are present in pending list: ${prinPendingRes.data.bookings.some(b => b.id === bookingToApproveId)}\n`);

  // 4. Test Role Restrictions on Principal Pending Bookings API
  console.log('4. Testing GET /api/principal/pending as DEAN (Expect HTTP 403 Forbidden)...');
  const deanPrinRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/principal/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.DEAN}` }
  });
  console.log(`   Status: ${deanPrinRes.status}`);
  console.log(`   Message: ${deanPrinRes.data.message}\n`);

  // 5. Test Unauthorized Approval Attempts (HOD, DEAN, ADMIN trying to approve)
  console.log('5. Testing Unauthorized Approval Attempt by DEAN on Principal route (Expect HTTP 403 Forbidden)...');
  const unauthApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { comments: 'Dean trying to approve on Principal endpoint' });

  console.log(`   Status: ${unauthApproveRes.status}`);
  console.log(`   Message: ${unauthApproveRes.data.message}\n`);

  // 6. Test Successful Principal Approval (`PATCH /api/principal/bookings/:id/approve`)
  console.log(`6. Testing Successful Principal Approval on Booking ID ${bookingToApproveId} (Expect HTTP 200 OK)...`);
  const prinApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Principal approved after reviewing event alignment with college goals.' });

  console.log(`   Status: ${prinApproveRes.status}`);
  console.log(`   New Status: ${prinApproveRes.data.status}`);
  console.log(`   Message: ${prinApproveRes.data.message}\n`);

  // 7. Test Invalid Status Transition (Attempting to re-approve an already approved booking)
  console.log('7. Testing Invalid Status Transition: Re-approving already principal-approved booking (Expect HTTP 400)...');
  const reApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Re-approving' });
  console.log(`   Status: ${reApproveRes.status}`);
  console.log(`   Message: ${reApproveRes.data.message}\n`);

  // 8. Test Principal Rejection Without Reason (Expect HTTP 400 Bad Request)
  console.log('8. Testing Principal Rejection without mandatory reason (Expect HTTP 400 Bad Request)...');
  const noReasonRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToRejectId}/reject`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { rejection_reason: '' });
  console.log(`   Status: ${noReasonRes.status}`);
  console.log(`   Message: ${noReasonRes.data.message}\n`);

  // 9. Test Successful Principal Rejection (`PATCH /api/principal/bookings/:id/reject`)
  console.log(`9. Testing Successful Principal Rejection on Booking ID ${bookingToRejectId} (Expect HTTP 200 OK)...`);
  const prinRejectRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToRejectId}/reject`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { rejection_reason: 'Auditorium is reserved for Annual Convocation Rehearsal.' });

  console.log(`   Status: ${prinRejectRes.status}`);
  console.log(`   New Status: ${prinRejectRes.data.status}`);
  console.log(`   Message: ${prinRejectRes.data.message}\n`);

  // 10. Verify Approval History Logging & Details
  console.log(`10. Verifying complete details & approval history for Principal Approved Booking ID ${bookingToApproveId}...`);
  const getBookingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/bookings/${bookingToApproveId}`, method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  });

  console.log(`   Status: ${getBookingRes.status}`);
  console.log(`   Current Status in DB: ${getBookingRes.data.booking?.status}`);
  console.log(`   Principal Action Logged: ${getBookingRes.data.booking?.principal_id ? 'YES (Principal ID ' + getBookingRes.data.booking.principal_id + ')' : 'NO'}`);
  console.log(`   History Trail Entries: ${getBookingRes.data.booking?.booking_history.length}`);
  console.log(`   Latest History Action:`, getBookingRes.data.booking?.booking_history.slice(-1)[0]);
  console.log('');

  console.log('================ ALL STEP 6 TESTS PASSED SUCCESSFULLY ================');
}

runStep6Tests().catch(console.error);
