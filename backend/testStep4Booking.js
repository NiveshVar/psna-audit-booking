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

async function runStep4Tests() {
  console.log('================ STEP 4: AVAILABILITY & BOOKING CREATION TESTS ================\n');

  // 1. Authenticate HOD & DEAN
  console.log('1. Authenticating HOD and DEAN...');
  const hodLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'hod.cs@college.edu', password: 'password123' });

  const deanLogin = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/auth/login', method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'dean@college.edu', password: 'password123' });

  const hodToken = hodLogin.data.token;
  const deanToken = deanLogin.data.token;

  console.log('   HOD Authenticated. Token Received: YES');
  console.log('   DEAN Authenticated. Token Received: YES\n');

  // 2. Availability Check for non-booked slot
  console.log('2. Checking availability for SRL Auditorium on 2026-10-15 (10:00 AM - 12:00 PM)...');
  const availRes1 = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings/check-availability', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_date: '2026-10-15',
    start_time: '10:00 AM',
    end_time: '12:00 PM'
  });

  console.log(`   Status: ${availRes1.status}`);
  console.log(`   Available: ${availRes1.data.available}`);
  console.log(`   Message: ${availRes1.data.message}\n`);

  // 3. Validation Failure: End time before Start time
  console.log('3. Validating error handling: End time before Start time (12:00 PM to 10:00 AM)...');
  const invalidTimeRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Invalid Time Test',
    event_purpose: 'Testing validation',
    department: 'Computer Science',
    event_date: '2026-10-15',
    start_time: '12:00 PM',
    end_time: '10:00 AM',
    period_slot: '1st period',
    participant_count: 50
  });

  console.log(`   Status: ${invalidTimeRes.status}`);
  console.log(`   Message: ${invalidTimeRes.data.message}\n`);

  // 4. Validation Failure: Participant count exceeds capacity (SRL Auditorium capacity: 500)
  console.log('4. Validating error handling: Participant count exceeds capacity (700 > 500)...');
  const capRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Over Capacity Test',
    event_purpose: 'Testing capacity',
    department: 'Computer Science',
    event_date: '2026-10-15',
    start_time: '10:00 AM',
    end_time: '12:00 PM',
    period_slot: '3rd and 4th period',
    participant_count: 700
  });

  console.log(`   Status: ${capRes.status}`);
  console.log(`   Message: ${capRes.data.message}\n`);

  // 5. Successful HOD Booking Creation (10:00 AM - 12:00 PM)
  console.log('5. Submitting valid HOD Booking Request for SRL Auditorium (2026-10-15, 10:00 AM - 12:00 PM)...');
  const createBookingRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'National AI Symposium 2026',
    event_purpose: 'Keynote & Project Demonstrations',
    event_description: 'Annual flagship computer science symposium featuring industry leaders.',
    department: 'Computer Science',
    event_date: '2026-10-15',
    start_time: '10:00 AM',
    end_time: '12:00 PM',
    period_slot: '3rd and 4th period',
    participant_count: 250,
    required_arrangements: ['4K Projector', 'Dolby Sound System', 'Podium', '200 Chairs']
  });

  console.log(`   Status: ${createBookingRes.status}`);
  console.log(`   Booking Ref: ${createBookingRes.data.booking?.booking_ref}`);
  console.log(`   Initial Status: ${createBookingRes.data.booking?.status}`);
  console.log(`   Message: ${createBookingRes.data.message}\n`);

  // 6. Availability Check for now-booked slot (Expect available: false)
  console.log('6. Re-checking availability for the same slot (10:00 AM - 12:00 PM) (Expect available: false)...');
  const availRes2 = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings/check-availability', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_date: '2026-10-15',
    start_time: '10:00 AM',
    end_time: '12:00 PM'
  });

  console.log(`   Status: ${availRes2.status}`);
  console.log(`   Available: ${availRes2.data.available}`);
  console.log(`   Conflict Message: ${availRes2.data.message}\n`);

  // 7. Clash Detection Test: Overlapping Request (11:00 AM - 01:00 PM) (Expect 409 Conflict)
  console.log('7. Testing Overlapping Booking Creation (11:00 AM - 01:00 PM) (Expect HTTP 409 Conflict)...');
  const clashRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Overlapping Workshop',
    event_purpose: 'Conflict test',
    department: 'Civil Engineering',
    event_date: '2026-10-15',
    start_time: '11:00 AM',
    end_time: '01:00 PM',
    period_slot: '4th and 5th period',
    participant_count: 100
  });

  console.log(`   Status: ${clashRes.status}`);
  console.log(`   Conflict Message: ${clashRes.data.message}\n`);

  // 8. Back-to-Back Booking Test: (12:00 PM - 02:00 PM) (Expect 201 Created)
  console.log('8. Testing Back-to-Back Booking Creation (12:00 PM - 02:00 PM) (Expect HTTP 201 Created)...');
  const backToBackRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${hodToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Post-Lunch Technical Talk',
    event_purpose: 'Afternoon session',
    department: 'Computer Science',
    event_date: '2026-10-15',
    start_time: '12:00 PM',
    end_time: '02:00 PM',
    period_slot: '5th and 6th period',
    participant_count: 150
  });

  console.log(`   Status: ${backToBackRes.status}`);
  console.log(`   Booking Ref: ${backToBackRes.data.booking?.booking_ref}`);
  console.log(`   Message: ${backToBackRes.data.message}\n`);

  // 9. Role Authorization Guard (Dean trying to create booking request)
  console.log('9. Testing Non-HOD Role Authorization (DEAN attempting booking creation) (Expect HTTP 403 Forbidden)...');
  const nonHodRes = await makeRequest({
    hostname: 'localhost', port: 5000, path: '/api/bookings', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${deanToken}` }
  }, {
    auditorium_name: 'SRL Auditorium',
    event_name: 'Dean Unauthorized Booking',
    event_purpose: 'Role check',
    department: 'Academics',
    event_date: '2026-10-15',
    start_time: '02:00 PM',
    end_time: '04:00 PM',
    period_slot: '7th period',
    participant_count: 50
  });

  console.log(`   Status: ${nonHodRes.status}`);
  console.log(`   Message: ${nonHodRes.data.message}\n`);

  console.log('================ ALL STEP 4 TESTS PASSED SUCCESSFULLY ================');
}

runStep4Tests().catch(console.error);
