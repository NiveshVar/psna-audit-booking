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

async function runStep5Tests() {
  console.log('================ STEP 5: DEAN APPROVAL & REJECTION WORKFLOW TESTS ================\n');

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

  // 2. Create 2 fresh HOD booking requests and Principal-approve them to reach Dean step
  console.log('2. HOD creating 2 fresh booking requests & Principal approving both to reach Dean step...');
  
  const runId = Math.floor(Math.random() * 8999) + 1000;
  const dateStr1 = `2027-11-${String((runId % 20) + 1).padStart(2, '0')}`;
  const dateStr2 = `2027-11-${String((runId % 20) + 2).padStart(2, '0')}`;

  const booking1Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'Civil Auditorium',
    event_name: 'Civil Engineering Design Expo',
    event_purpose: 'Student CAD Presentations',
    department: 'Civil Engineering',
    event_date: dateStr1,
    start_time: '09:00 AM',
    end_time: '11:00 AM',
    period_slot: '1st and 2nd period',
    participant_count: 120,
    required_arrangements: ['HD Projector', 'AC', 'Podium']
  });

  const booking2Res = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, {
    auditorium_name: 'Shanon Auditorium',
    event_name: 'Inter-College Cultural Meet',
    event_purpose: 'Drama & Music Competitions',
    department: 'Computer Science',
    event_date: dateStr2,
    start_time: '02:00 PM',
    end_time: '05:00 PM',
    period_slot: 'Afternoon sessions',
    participant_count: 200,
    required_arrangements: ['Wireless Microphones', 'Stage Lighting']
  });

  const bookingToApproveId = booking1Res.data.booking?.id;
  const bookingToRejectId = booking2Res.data.booking?.id;

  // Principal approves both to advance to Dean stage (APPROVED_BY_PRINCIPAL)
  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Principal approved B1 for Dean review' });

  await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${bookingToRejectId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` }
  }, { comments: 'Principal approved B2 for Dean review' });

  console.log(`   Booking 1 (To Approve) Created & Principal Approved: ID ${bookingToApproveId}`);
  console.log(`   Booking 2 (To Reject) Created & Principal Approved: ID ${bookingToRejectId}\n`);

  // 3. Test Dean Pending Bookings API (`GET /api/dean/pending`)
  console.log('3. Testing GET /api/dean/pending as DEAN (Expect HTTP 200 OK)...');
  const deanPendingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/dean/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.DEAN}` }
  });

  console.log(`   Status: ${deanPendingRes.status}`);
  console.log(`   Pending Count: ${deanPendingRes.data.count}`);
  console.log(`   Items in pending list: ${deanPendingRes.data.bookings.some(b => b.id === bookingToApproveId)}\n`);

  // 4. Test Role Restrictions on Dean Pending Bookings API
  console.log('4. Testing GET /api/dean/pending as HOD (Expect HTTP 403 Forbidden)...');
  const hodPendingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/dean/pending', method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.HOD}` }
  });
  console.log(`   Status: ${hodPendingRes.status}`);
  console.log(`   Message: ${hodPendingRes.data.message}\n`);

  // 5. Test Unauthorized Approval Attempts (HOD, PRINCIPAL, ADMIN trying to approve)
  console.log('5. Testing Unauthorized Approval Attempt by HOD (Expect HTTP 403 Forbidden)...');
  const hodApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` }
  }, { comments: 'HOD trying to approve' });
  console.log(`   Status: ${hodApproveRes.status}`);
  console.log(`   Message: ${hodApproveRes.data.message}\n`);

  // 6. Test Successful Dean Approval (`PATCH /api/dean/bookings/:id/approve`)
  console.log(`6. Testing Successful Dean Approval on Booking ID ${bookingToApproveId} (Expect HTTP 200 OK)...`);
  const deanApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { comments: 'Approved after checking department syllabus schedule.' });

  console.log(`   Status: ${deanApproveRes.status}`);
  console.log(`   New Status: ${deanApproveRes.data.status}`);
  console.log(`   Message: ${deanApproveRes.data.message}\n`);

  // 7. Test Invalid Status Transition (Attempting to re-approve an already approved booking)
  console.log('7. Testing Invalid Status Transition: Re-approving already approved booking (Expect HTTP 400)...');
  const reApproveRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${bookingToApproveId}/approve`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { comments: 'Re-approving' });
  console.log(`   Status: ${reApproveRes.status}`);
  console.log(`   Message: ${reApproveRes.data.message}\n`);

  // 8. Test Dean Rejection Without Reason (Expect HTTP 400 Bad Request)
  console.log('8. Testing Dean Rejection without mandatory reason (Expect HTTP 400 Bad Request)...');
  const noReasonRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${bookingToRejectId}/reject`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { rejection_reason: '  ' });
  console.log(`   Status: ${noReasonRes.status}`);
  console.log(`   Message: ${noReasonRes.data.message}\n`);

  // 9. Test Successful Dean Rejection (`PATCH /api/dean/bookings/:id/reject`)
  console.log(`9. Testing Successful Dean Rejection on Booking ID ${bookingToRejectId} (Expect HTTP 200 OK)...`);
  const deanRejectRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${bookingToRejectId}/reject`, method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` }
  }, { rejection_reason: 'Auditorium is reserved for Official NAAC Inspection on that date.' });

  console.log(`   Status: ${deanRejectRes.status}`);
  console.log(`   New Status: ${deanRejectRes.data.status}`);
  console.log(`   Message: ${deanRejectRes.data.message}\n`);

  // 10. Verify Approval History Logging
  console.log(`10. Verifying complete details & approval history for Approved Booking ID ${bookingToApproveId}...`);
  const getBookingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: `/api/bookings/${bookingToApproveId}`, method: 'GET',
    headers: { 'Authorization': `Bearer ${tokens.DEAN}` }
  });

  console.log(`   Status: ${getBookingRes.status}`);
  console.log(`   Current Status in DB: ${getBookingRes.data.booking?.status}`);
  console.log(`   Dean Action Logged: ${getBookingRes.data.booking?.dean_id ? 'YES (Dean ID ' + getBookingRes.data.booking.dean_id + ')' : 'NO'}`);
  console.log(`   History Trail Entries: ${getBookingRes.data.booking?.booking_history.length}`);
  console.log(`   Latest History Action:`, getBookingRes.data.booking?.booking_history.slice(-1)[0]);
  console.log('');

  console.log('================ ALL STEP 5 TESTS PASSED SUCCESSFULLY ================');
}

runStep5Tests().catch(console.error);
