const {
  notifyDeanNewBooking,
  notifyPrincipalDeanApproved,
  notifyHodDeanRejected,
  notifyAdminPrincipalApproved,
  notifyHodAndDeanPrincipalRejected,
  notifyFinalConfirmation
} = require('./src/services/emailService');

async function testEmailWorkflow() {
  console.log('================ TESTING COMPLETE EMAIL WORKFLOW ================\n');

  const sampleBooking = {
    id: 101,
    booking_ref: 'AUD-20261025-TEST',
    auditorium_name: 'SRL Auditorium',
    hod_name: 'Dr. Alan Turing',
    hod_email: 'hod.cs@college.edu',
    dean_email: 'dean@college.edu',
    principal_email: 'principal@college.edu',
    admin_email: 'admin@college.edu',
    event_name: 'Annual AI & Robotics Conference 2026',
    event_purpose: 'Keynote Speeches & Live Demos',
    department: 'Computer Science',
    event_date: '2026-10-25',
    start_time: '10:00:00',
    end_time: '13:00:00',
    duration_hours: '3.00',
    period_slot: '3rd, 4th and 5th period',
    participant_count: 300,
    required_arrangements: ['4K Projector', 'Dolby Audio', 'Stage Lighting'],
    admin_remarks: 'All AV & Seating verified.'
  };

  console.log('1. Testing HOD Submission -> Email to Dean...');
  const res1 = await notifyDeanNewBooking(sampleBooking, sampleBooking.dean_email);
  console.log(`   Message ID: ${res1?.messageId ? 'YES (' + res1.messageId + ')' : 'NO'}\n`);

  console.log('2. Testing Dean Approval -> Email to Principal...');
  const res2 = await notifyPrincipalDeanApproved(sampleBooking, sampleBooking.principal_email);
  console.log(`   Message ID: ${res2?.messageId ? 'YES (' + res2.messageId + ')' : 'NO'}\n`);

  console.log('3. Testing Dean Rejection -> Email to HOD with Reason...');
  const res3 = await notifyHodDeanRejected(sampleBooking, sampleBooking.hod_email, 'Auditorium reserved for college governing body meeting.');
  console.log(`   Message ID: ${res3?.messageId ? 'YES (' + res3.messageId + ')' : 'NO'}\n`);

  console.log('4. Testing Principal Approval -> Emails to Admin, HOD & Dean...');
  await notifyAdminPrincipalApproved(sampleBooking, sampleBooking.admin_email, sampleBooking.hod_email, sampleBooking.dean_email);
  console.log('   Dispatched to Admin, HOD, and Dean.\n');

  console.log('5. Testing Principal Rejection -> Emails to HOD & Dean...');
  await notifyHodAndDeanPrincipalRejected(sampleBooking, sampleBooking.hod_email, sampleBooking.dean_email, 'Overlaps with University Semester Examination Schedule.');
  console.log('   Dispatched to HOD and Dean.\n');

  console.log('6. Testing Admin Final Confirmation -> Emails to HOD, Dean & Principal...');
  await notifyFinalConfirmation(sampleBooking, sampleBooking.hod_email, sampleBooking.dean_email, sampleBooking.principal_email);
  console.log('   Dispatched to HOD, Dean, and Principal.\n');

  console.log('================ EMAIL WORKFLOW TEST PASSED SUCCESSFULLY ================');
}

testEmailWorkflow().catch(err => {
  console.error('❌ Email Workflow Test Failed:', err);
  process.exit(1);
});
