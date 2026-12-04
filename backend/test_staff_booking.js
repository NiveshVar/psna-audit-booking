const http = require('http');
const { Pool } = require('pg');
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
  console.log('=== TESTING BOOKING STAFF NAME & PHONE INTEGRATION ===\n');

  // Login users
  const hodLogin = await apiRequest('POST', '/api/auth/login', { email: 'hod.cs@college.edu', password: 'password123' });
  const hodToken = hodLogin.body.token;
  const hodUser = hodLogin.body.user;
  console.log('HOD Logged in:', hodUser.email, 'Department:', hodUser.department || 'CS');

  const principalLogin = await apiRequest('POST', '/api/auth/login', { email: 'principal@college.edu', password: 'password123' });
  const principalToken = principalLogin.body.token;

  const deanLogin = await apiRequest('POST', '/api/auth/login', { email: 'dean@college.edu', password: 'password123' });
  const deanToken = deanLogin.body.token;

  const adminLogin = await apiRequest('POST', '/api/auth/login', { email: 'admin@college.edu', password: 'password123' });
  const adminToken = adminLogin.body.token;

  // 1. Create Booking with Staff Name & Phone
  const staffName = 'Dr. Priya Kumar';
  const staffPhone = '9876543210';
  const testDate = `2026-12-${Math.floor(Math.random() * 20) + 10}`;

  const createRes = await apiRequest('POST', '/api/bookings', {
    auditorium_id: 1,
    auditorium_name: 'SRL Auditorium',
    event_name: 'AI & Robotics National Symposium',
    event_purpose: 'Academic Conference',
    event_description: 'National level symposium on AI',
    department: hodUser.department || 'Computer Science & Engineering',
    event_date: testDate,
    start_time: '09:00',
    end_time: '11:00',
    period_slot: 'Morning',
    participant_count: 150,
    booking_staff_name: staffName,
    booking_staff_phone: staffPhone
  }, hodToken);

  console.log('Create Booking Status:', createRes.status);
  const bookingId = createRes.body.booking?.id || createRes.body.id;
  console.log('Created Booking ID:', bookingId);

  // 2. Check Database record
  const dbRes = await pool.query('SELECT id, booking_staff_name, booking_staff_phone FROM bookings WHERE id = $1', [bookingId]);
  console.log('DB Record:', dbRes.rows[0]);
  if (dbRes.rows[0].booking_staff_name !== staffName) throw new Error('DB Staff Name mismatch');
  if (dbRes.rows[0].booking_staff_phone !== staffPhone) throw new Error('DB Staff Phone mismatch');
  console.log('✓ Step 1: Database persistence verified!\n');

  // 3. Principal fetch
  const principalFetch = await apiRequest('GET', '/api/principal/pending', null, principalToken);
  const principalBooking = (principalFetch.body.bookings || []).find(b => Number(b.id) === Number(bookingId));
  console.log('Principal View Staff Name:', principalBooking?.booking_staff_name, 'Staff Phone:', principalBooking?.booking_staff_phone);
  if (principalBooking?.booking_staff_name !== staffName) throw new Error('Principal view staff name missing');
  console.log('✓ Step 2: Principal view verified!\n');

  // 4. Principal approves & Dean fetch
  await apiRequest('POST', `/api/principal/bookings/${bookingId}/approve`, { status: 'APPROVED', remarks: 'Recommended' }, principalToken);
  const deanFetch = await apiRequest('GET', '/api/dean/pending', null, deanToken);
  const deanBooking = (deanFetch.body.bookings || []).find(b => Number(b.id) === Number(bookingId));
  console.log('Dean View Staff Name:', deanBooking?.booking_staff_name, 'Staff Phone:', deanBooking?.booking_staff_phone);
  if (deanBooking?.booking_staff_name !== staffName) throw new Error('Dean view staff name missing');
  console.log('✓ Step 3: Dean view verified!\n');

  // 5. Dean approves & Admin fetch
  await apiRequest('POST', `/api/dean/bookings/${bookingId}/approve`, { status: 'APPROVED', remarks: 'Sanctioned' }, deanToken);
  const adminFetch = await apiRequest('GET', '/api/admin/pending', null, adminToken);
  const adminBooking = (adminFetch.body.bookings || []).find(b => Number(b.id) === Number(bookingId));
  console.log('Hall Admin View Staff Name:', adminBooking?.booking_staff_name, 'Staff Phone:', adminBooking?.booking_staff_phone);
  if (adminBooking?.booking_staff_name !== staffName) throw new Error('Hall Admin view staff name missing');
  console.log('✓ Step 4: Hall Admin view verified!\n');

  console.log('=== ALL BOOKING STAFF FIELDS INTEGRATION TESTS PASSED! ===');
  await pool.end();
}

runTests().catch(err => {
  console.error('TEST ERROR:', err);
  process.exit(1);
});
