const http = require('http');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  host: process.env.DB_HOST || 'localhost',
  database: process.env.DB_NAME || 'auditorium_db',
  password: process.env.DB_PASSWORD || 'postgres',
  port: process.env.DB_PORT || 5432,
});

async function apiRequest(method, path, data = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = data ? JSON.stringify(data) : '';
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request({
      hostname: 'localhost',
      port: 5000,
      path: path,
      method: method,
      headers: headers
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          resolve({ status: res.statusCode, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, body });
        }
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING HOD CANCELLATION INTEGRATION TESTS ===\n');

  // Login users
  const hodLogin = await apiRequest('POST', '/api/auth/login', { email: 'hod.cs@college.edu', password: 'password123' });
  const hodToken = hodLogin.body.token;
  const hodUser = hodLogin.body.user;
  console.log('HOD Logged in:', hodUser.email, 'Department:', hodUser.department || 'CS');

  const hod2Token = jwt.sign(
    { id: 99999, email: 'other.hod@college.edu', role: 'HOD', department: 'EEE' },
    process.env.JWT_SECRET || 'your-secret-key-min-32-chars-long-for-jwt-verification'
  );

  const principalLogin = await apiRequest('POST', '/api/auth/login', { email: 'principal@college.edu', password: 'password123' });
  const principalToken = principalLogin.body.token;

  const deanLogin = await apiRequest('POST', '/api/auth/login', { email: 'dean@college.edu', password: 'password123' });
  const deanToken = deanLogin.body.token;

  const adminLogin = await apiRequest('POST', '/api/auth/login', { email: 'admin@college.edu', password: 'password123' });
  const adminToken = adminLogin.body.token;

  const buildPayload = (title, date) => ({
    auditorium_id: 1,
    auditorium_name: 'SRL Auditorium',
    event_name: title,
    event_purpose: 'Seminar',
    event_description: 'Test Event Description',
    department: hodUser.department || 'Computer Science & Engineering',
    event_date: date,
    start_time: '09:00',
    end_time: '11:00',
    period_slot: 'Morning',
    participant_count: 100
  });

  // TEST 1: Create booking and HOD cancels
  console.log('--- TEST 1: HOD Creates & Cancels ---');
  const createRes1 = await apiRequest('POST', '/api/bookings', buildPayload('Test Event 1 - Cancel Immediate', '2026-11-01'), hodToken);
  const booking1Id = createRes1.body.booking?.id || createRes1.body.id;
  console.log('Create Booking 1 ID:', booking1Id);

  const cancelRes1 = await apiRequest('POST', `/api/bookings/${booking1Id}/cancel`, {}, hodToken);
  console.log('Cancel Booking 1 Status:', cancelRes1.status, 'Msg:', cancelRes1.body.message);

  const dbCheck1 = await pool.query('SELECT id, status, event_name FROM bookings WHERE id = $1', [booking1Id]);
  console.log('DB Check 1 - Booking exists in DB:', dbCheck1.rows.length > 0, 'Status in DB:', dbCheck1.rows[0]?.status);
  if (dbCheck1.rows[0]?.status !== 'CANCELLED') throw new Error('TEST 1 FAILED: DB Status is not CANCELLED');
  console.log('TEST 1 PASSED!\n');

  // TEST 2: Principal receives it -> HOD cancels -> Principal cannot approve
  console.log('--- TEST 2: HOD Cancels while Pending Principal Approval ---');
  const createRes2 = await apiRequest('POST', '/api/bookings', buildPayload('Test Event 2 - Principal Pending', '2026-11-02'), hodToken);
  const booking2Id = createRes2.body.booking?.id || createRes2.body.id;

  // Cancel before Principal approves
  await apiRequest('POST', `/api/bookings/${booking2Id}/cancel`, {}, hodToken);

  // Principal tries to approve
  const principalApproveRes = await apiRequest('POST', `/api/principal/bookings/${booking2Id}/approve`, { status: 'APPROVED', remarks: 'Looks good' }, principalToken);
  console.log('Principal Approval Attempt on Cancelled Booking Status:', principalApproveRes.status, 'Error:', principalApproveRes.body.error || principalApproveRes.body.message);
  if (principalApproveRes.status < 400) throw new Error('TEST 2 FAILED: Principal was able to approve cancelled booking!');
  console.log('TEST 2 PASSED!\n');

  // TEST 3: Principal approves -> Dean receives it -> HOD cancels -> Dean cannot approve
  console.log('--- TEST 3: Principal Approves -> HOD Cancels -> Dean cannot approve ---');
  const createRes3 = await apiRequest('POST', '/api/bookings', buildPayload('Test Event 3 - Dean Pending', '2026-11-03'), hodToken);
  const booking3Id = createRes3.body.booking?.id || createRes3.body.id;

  // Principal approves
  const pApprove3 = await apiRequest('POST', `/api/principal/bookings/${booking3Id}/approve`, { status: 'APPROVED', remarks: 'Approved by principal' }, principalToken);
  console.log('Principal approved Booking 3 Status:', pApprove3.status);

  // HOD cancels
  await apiRequest('POST', `/api/bookings/${booking3Id}/cancel`, {}, hodToken);

  // Dean tries to approve
  const deanApproveRes = await apiRequest('POST', `/api/dean/bookings/${booking3Id}/approve`, { status: 'APPROVED', remarks: 'Approved by dean' }, deanToken);
  console.log('Dean Approval Attempt on Cancelled Booking Status:', deanApproveRes.status, 'Error:', deanApproveRes.body.error || deanApproveRes.body.message);
  if (deanApproveRes.status < 400) throw new Error('TEST 3 FAILED: Dean was able to approve cancelled booking!');
  console.log('TEST 3 PASSED!\n');

  // TEST 4: Principal approves -> Dean approves -> Hall Admin receives it -> HOD cancels -> Hall Admin cannot process
  console.log('--- TEST 4: Principal & Dean Approve -> HOD Cancels -> Hall Admin cannot confirm ---');
  const createRes4 = await apiRequest('POST', '/api/bookings', buildPayload('Test Event 4 - Admin Pending', '2026-11-04'), hodToken);
  const booking4Id = createRes4.body.booking?.id || createRes4.body.id;

  await apiRequest('POST', `/api/principal/bookings/${booking4Id}/approve`, { status: 'APPROVED', remarks: 'Approved' }, principalToken);
  await apiRequest('POST', `/api/dean/bookings/${booking4Id}/approve`, { status: 'APPROVED', remarks: 'Approved' }, deanToken);

  // HOD cancels
  await apiRequest('POST', `/api/bookings/${booking4Id}/cancel`, {}, hodToken);

  // Hall Admin tries to confirm
  const adminConfirmRes = await apiRequest('POST', `/api/admin/bookings/${booking4Id}/confirm`, { remarks: 'Final booking' }, adminToken);
  console.log('Admin Confirmation Attempt on Cancelled Booking Status:', adminConfirmRes.status, 'Error:', adminConfirmRes.body.error || adminConfirmRes.body.message);
  if (adminConfirmRes.status < 400) throw new Error('TEST 4 FAILED: Hall Admin was able to confirm cancelled booking!');
  console.log('TEST 4 PASSED!\n');

  // TEST 5: Cancelled booking returned on refresh with status CANCELLED
  console.log('--- TEST 5: Refresh Dashboard shows CANCELLED status ---');
  const myBookingsRes = await apiRequest('GET', '/api/bookings/my-requests', null, hodToken);
  const bookingsList = myBookingsRes.body.bookings || [];
  console.log('My Bookings Count:', bookingsList.length, 'Target Booking ID:', booking1Id);
  const cancelledInList = bookingsList.find(b => Number(b.id) === Number(booking1Id));
  console.log('Found Cancelled Booking in My Bookings:', !!cancelledInList, 'Status:', cancelledInList?.status);
  if (!cancelledInList || cancelledInList.status !== 'CANCELLED') throw new Error('TEST 5 FAILED: Status in dashboard fetch is not CANCELLED');
  console.log('TEST 5 PASSED!\n');

  // TEST 6: Another HOD tries to cancel someone else's booking -> rejected 403
  console.log('--- TEST 6: Unauthorized HOD Cancellation Attempt ---');
  const unauthorizedCancelRes = await apiRequest('POST', `/api/bookings/${booking2Id}/cancel`, {}, hod2Token);
  console.log('Unauthorized Cancellation Attempt Status:', unauthorizedCancelRes.status, 'Msg:', unauthorizedCancelRes.body.error || unauthorizedCancelRes.body.message);
  if (unauthorizedCancelRes.status !== 403) throw new Error(`TEST 6 FAILED: Expected 403 Forbidden, got ${unauthorizedCancelRes.status}`);
  console.log('TEST 6 PASSED!\n');

  console.log('=== ALL 6 TESTS PASSED SUCCESSFULLY! ===');
  await pool.end();
}

runTests().catch(err => {
  console.error('TEST SUITE ERROR:', err);
  process.exit(1);
});
