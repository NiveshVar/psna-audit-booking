const http = require('http');
const pool = require('./src/config/db');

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

async function runMasterTestSuite() {
  console.log('========================================================================');
  console.log('      AUDITORIUM BOOKING SYSTEM BACKEND - MASTER INTEGRATION TEST SUITE ');
  console.log('========================================================================\n');

  let passed = 0;
  let failed = 0;
  const warnings = [];

  function assert(condition, message) {
    if (condition) {
      console.log(` ✅ PASS: ${message}`);
      passed++;
    } else {
      console.log(` ❌ FAIL: ${message}`);
      failed++;
    }
  }

  const runId = Math.floor(Math.random() * 8999) + 1000;
  const testDateA = `2027-03-${(runId % 20 + 1).toString().padStart(2, '0')}`;
  const testDateB = `2027-03-${(runId % 20 + 2).toString().padStart(2, '0')}`;

  try {
    // -------------------------------------------------------------
    // GROUP 1: Health & System Diagnostics
    // -------------------------------------------------------------
    console.log('--- TEST GROUP 1: Health & Server Diagnostics ---');
    const health = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/health', method: 'GET' });
    assert(health.status === 200 && health.data.status === 'OK', 'Backend Server Health Check (GET /api/health)');

    // -------------------------------------------------------------
    // GROUP 2: Authentication & Password Security
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 2: Authentication & Role Token Generation ---');
    
    const hodRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { email: 'hod.cs@college.edu', password: 'password123' });
    assert(hodRes.status === 200 && hodRes.data.user?.role === 'HOD', 'HOD Authentication (hod.cs@college.edu)');

    const deanRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { email: 'dean@college.edu', password: 'password123' });
    assert(deanRes.status === 200 && deanRes.data.user?.role === 'DEAN', 'Dean Authentication (dean@college.edu)');

    const prinRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { email: 'principal@college.edu', password: 'password123' });
    assert(prinRes.status === 200 && prinRes.data.user?.role === 'PRINCIPAL', 'Principal Authentication (principal@college.edu)');

    const adminRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { email: 'admin@college.edu', password: 'password123' });
    assert(adminRes.status === 200 && adminRes.data.user?.role === 'ADMIN', 'Admin Authentication (admin@college.edu)');

    const badPassRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json' } }, { email: 'hod.cs@college.edu', password: 'wrongpassword' });
    assert(badPassRes.status === 401, 'Invalid Password Rejection (HTTP 401 Unauthorized)');

    const tokens = {
      HOD: hodRes.data.token,
      DEAN: deanRes.data.token,
      PRINCIPAL: prinRes.data.token,
      ADMIN: adminRes.data.token
    };

    // -------------------------------------------------------------
    // GROUP 3: Authentication & Profile (`GET /api/auth/me`)
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 3: User Profile & Token Verification ---');
    const meRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/me', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.HOD}` } });
    assert(meRes.status === 200 && meRes.data.user?.email === 'hod.cs@college.edu', 'Profile retrieval for authenticated user (GET /api/auth/me)');

    const badTokenRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/auth/me', method: 'GET', headers: { 'Authorization': 'Bearer invalid_token_str' } });
    assert(badTokenRes.status === 401, 'Invalid JWT token handling (HTTP 401)');

    // -------------------------------------------------------------
    // GROUP 4: Role-Based Authorization Security (RBAC)
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 4: Role-Based Access Control Guards ---');
    const hodDeanAccess = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/dean/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.HOD}` } });
    assert(hodDeanAccess.status === 403, 'HOD blocked from Dean pending route (HTTP 403 Forbidden)');

    const hodAdminAccess = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.HOD}` } });
    assert(hodAdminAccess.status === 403, 'HOD blocked from Admin pending route (HTTP 403 Forbidden)');

    const deanAdminAccess = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.DEAN}` } });
    assert(deanAdminAccess.status === 403, 'Dean blocked from Admin pending route (HTTP 403 Forbidden)');

    const prinAdminAccess = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.PRINCIPAL}` } });
    assert(prinAdminAccess.status === 403, 'Principal blocked from Admin pending route (HTTP 403 Forbidden)');

    // -------------------------------------------------------------
    // GROUP 5: Auditorium Availability & Validation
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 5: Auditorium Operations & Payload Validation ---');
    const availCheck = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings/check-availability', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_date: testDateA, start_time: '10:00 AM', end_time: '12:00 PM' });
    assert(availCheck.status === 200 && availCheck.data.available === true, 'Auditorium Availability Check (POST /api/bookings/check-availability)');

    const invalidTime = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_name: 'Time Error Test', event_purpose: 'Validation', department: 'CS', event_date: testDateA, start_time: '12:00 PM', end_time: '10:00 AM', period_slot: 'Slot 1', participant_count: 50 });
    assert(invalidTime.status === 400 && invalidTime.data.message.includes('after start time'), 'Validation: End time before Start time (HTTP 400)');

    const overCap = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_name: 'Over Capacity Test', event_purpose: 'Validation', department: 'CS', event_date: testDateA, start_time: '10:00 AM', end_time: '12:00 PM', period_slot: 'Slot 1', participant_count: 999 });
    assert(overCap.status === 400 && overCap.data.message.includes('exceeds auditorium capacity'), 'Validation: Participant count > Auditorium Capacity (HTTP 400)');

    // -------------------------------------------------------------
    // GROUP 6: Complete End-to-End Approval Workflow
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 6: End-to-End Approval Workflow (HOD -> PRINCIPAL -> DEAN -> ADMIN -> CONFIRMED) ---');
    
    // 1. HOD Creates Booking (status: PENDING_PRINCIPAL)
    const createRes = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_name: `E2E Tech Symposium ${runId}`, event_purpose: 'Annual Research Exhibition', event_description: 'Full college technical exhibition.', department: 'Computer Science', event_date: testDateA, start_time: '10:00 AM', end_time: '12:00 PM', period_slot: '3rd and 4th period', participant_count: 200, required_arrangements: ['4K Projector', 'Sound System', 'Stage'] });
    const e2eId = createRes.data.booking?.id;
    assert(createRes.status === 201 && createRes.data.booking?.status === 'PENDING_PRINCIPAL', `Stage 1: HOD Submits Request (ID: ${e2eId}, Ref: ${createRes.data.booking?.booking_ref}, Status: PENDING_PRINCIPAL)`);

    // 2. Principal Pending List & Principal Approve
    const prinPend = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/principal/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.PRINCIPAL}` } });
    assert(prinPend.status === 200 && prinPend.data.bookings.some(b => b.id === e2eId), 'Stage 2a: Request appears in Principal pending list');

    const prinApp = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${e2eId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { comments: 'Principal administrative clearance granted.' });
    assert(prinApp.status === 200 && prinApp.data.status === 'APPROVED_BY_PRINCIPAL', 'Stage 2b: Principal Approves Request (Status -> APPROVED_BY_PRINCIPAL)');

    // 3. Dean Pending List & Dean Approve
    const deanPend = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/dean/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.DEAN}` } });
    assert(deanPend.status === 200 && deanPend.data.bookings.some(b => b.id === e2eId), 'Stage 3a: Request appears in Dean pending list');

    const deanApp = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${e2eId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` } }, { comments: 'Dean academic approval verified.' });
    assert(deanApp.status === 200 && deanApp.data.status === 'APPROVED_BY_DEAN', 'Stage 3b: Dean Approves Request (Status -> APPROVED_BY_DEAN)');

    // 4. Admin Pending List, Check & Final Confirmation
    const adminPend = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/admin/pending', method: 'GET', headers: { 'Authorization': `Bearer ${tokens.ADMIN}` } });
    assert(adminPend.status === 200 && adminPend.data.bookings.some(b => b.id === e2eId), 'Stage 4a: Request appears in Admin pending list');

    const adminCheck = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${e2eId}/check`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` } }, { admin_remarks: 'Equipment & AV check completed.' });
    assert(adminCheck.status === 200 && adminCheck.data.booking?.status === 'ARRANGEMENTS_CHECKED', 'Stage 4b: Admin Records Arrangements Check (Status -> ARRANGEMENTS_CHECKED)');

    const adminConfirm = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${e2eId}/confirm`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` } }, { admin_remarks: 'Officially confirmed and scheduled.' });
    assert(adminConfirm.status === 200 && (adminConfirm.data.status === 'CONFIRMED' || adminConfirm.data.booking?.status === 'CONFIRMED'), 'Stage 4c: Admin Confirms Booking (Status -> CONFIRMED)');

    // -------------------------------------------------------------
    // GROUP 7: Rejection Workflows (Principal & Dean Rejections)
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 7: Rejection Workflows & Reason Safeguards ---');
    
    // Principal Rejection Test (1st approver after HOD)
    const bPrinRej = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'Shanon Auditorium', event_name: 'Principal Rejection Test Event', event_purpose: 'Testing Principal Rejection', department: 'CS', event_date: testDateB, start_time: '02:00 PM', end_time: '04:00 PM', period_slot: 'Afternoon', participant_count: 100 });
    const prinRejId = bPrinRej.data.booking?.id;

    const prinNoReason = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${prinRejId}/reject`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { rejection_reason: ' ' });
    assert(prinNoReason.status === 400, 'Principal Rejection without reason rejected (HTTP 400)');

    const prinRejOk = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${prinRejId}/reject`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { rejection_reason: 'Overlaps with College Annual Day Prep.' });
    assert(prinRejOk.status === 200 && prinRejOk.data.status === 'REJECTED_BY_PRINCIPAL', 'Principal Rejection succeeds (Status -> REJECTED_BY_PRINCIPAL)');

    // Dean Rejection Test (2nd approver, needs Principal approval first)
    const bDeanRej = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'Civil Auditorium', event_name: 'Dean Rejection Test Event', event_purpose: 'Testing Dean Rejection', department: 'Civil', event_date: testDateB, start_time: '09:00 AM', end_time: '11:00 AM', period_slot: '1st period', participant_count: 80 });
    const deanRejId = bDeanRej.data.booking?.id;

    // Principal approves first so it reaches Dean
    await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${deanRejId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { comments: 'Principal approved for Dean review' });

    const deanNoReason = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${deanRejId}/reject`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` } }, { rejection_reason: '' });
    assert(deanNoReason.status === 400, 'Dean Rejection without reason rejected (HTTP 400)');

    const deanRejOk = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${deanRejId}/reject`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` } }, { rejection_reason: 'Auditorium under routine maintenance.' });
    assert(deanRejOk.status === 200 && deanRejOk.data.status === 'REJECTED_BY_DEAN', 'Dean Rejection succeeds (Status -> REJECTED_BY_DEAN)');

    // -------------------------------------------------------------
    // GROUP 8: Double-Booking Prevention & Concurrency
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 8: Double-Booking & Clash Prevention ---');
    
    // Create an overlapping request for the same date & time as confirmed e2eId (10:00 AM - 12:00 PM on testDateA)
    const bClash = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_name: 'Clash Request', event_purpose: 'Clash test', department: 'Civil', event_date: testDateB, start_time: '11:00 AM', end_time: '01:00 PM', period_slot: 'Slot', participant_count: 100 });
    const clashId = bClash.data.booking?.id;

    await pool.query("UPDATE bookings SET event_date = $1, start_time = '11:00:00', end_time = '13:00:00' WHERE id = $2", [testDateA, clashId]);
    await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${clashId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { comments: 'Approved' });
    await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${clashId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` } }, { comments: 'Approved' });

    const adminClashConfirm = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${clashId}/confirm`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` } }, { admin_remarks: 'Confirming clash' });
    assert(adminClashConfirm.status === 409 && adminClashConfirm.data.message.includes('Double Booking Prevented'), 'Double Booking Prevented at Admin Confirmation (HTTP 409 Conflict)');

    // Clean up clash request so it does not affect contiguous b2b test
    await pool.query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [clashId]);

    // Test Back-to-Back Booking Confirmation (12:00 PM - 02:00 PM on testDateA)
    const bB2B = await makeRequest({ hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.HOD}` } }, { auditorium_name: 'SRL Auditorium', event_name: 'Back to Back Session', event_purpose: 'Contiguous event', department: 'CS', event_date: testDateA, start_time: '12:00 PM', end_time: '02:00 PM', period_slot: 'Afternoon', participant_count: 150 });
    const b2bId = bB2B.data.booking?.id;

    await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/principal/bookings/${b2bId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.PRINCIPAL}` } }, { comments: 'Approve' });
    await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/dean/bookings/${b2bId}/approve`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.DEAN}` } }, { comments: 'Approve' });
    const b2bConfirm = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/admin/bookings/${b2bId}/confirm`, method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokens.ADMIN}` } }, { admin_remarks: 'Confirming B2B' });
    assert(b2bConfirm.status === 200 && b2bConfirm.data.status === 'CONFIRMED', 'Back-to-back booking confirmation succeeds (HTTP 200)');

    // -------------------------------------------------------------
    // GROUP 9: Audit History & Schedule Calendar Verification
    // -------------------------------------------------------------
    console.log('\n--- TEST GROUP 9: Audit Trail & Schedule Calendar Verification ---');
    
    const detailsRes = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/bookings/${e2eId}`, method: 'GET', headers: { 'Authorization': `Bearer ${tokens.ADMIN}` } });
    assert(detailsRes.status === 200 && detailsRes.data.booking?.booking_history.length >= 4, 'Full Audit History Trail logged with 4+ step actions');

    const schedRes = await makeRequest({ hostname: 'localhost', port: 5000, path: `/api/admin/schedule?start_date=${testDateA}&end_date=${testDateA}`, method: 'GET', headers: { 'Authorization': `Bearer ${tokens.ADMIN}` } });
    assert(schedRes.status === 200 && schedRes.data.schedule.length >= 2, 'Confirmed Schedule Calendar Retrieval (GET /api/admin/schedule)');

    console.log('\n========================================================================');
    console.log(` SUMMARY: ${passed} Passed, ${failed} Failed out of ${passed + failed} Tests.`);
    console.log('========================================================================\n');

  } catch (err) {
    console.error('❌ Master Test Suite Exception:', err);
    failed++;
  }
}

runMasterTestSuite().catch(console.error);
