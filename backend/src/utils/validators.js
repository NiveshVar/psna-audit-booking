/**
 * Input Validators for Booking System
 */

function validateBookingSubmission(data, { requireStaff = true } = {}) {
  const errors = [];

  if (!data.auditorium_id && !data.auditorium_name) {
    errors.push('Auditorium selection is required.');
  }

  if (!data.event_name || data.event_name.trim().length === 0) {
    errors.push('Event name is required.');
  }

  if (!data.event_purpose || data.event_purpose.trim().length === 0) {
    errors.push('Event purpose is required.');
  }

  if (!data.department || data.department.trim().length === 0) {
    errors.push('Department is required.');
  }

  if (!data.event_date) {
    errors.push('Event date is required.');
  } else {
    const parsedDate = new Date(data.event_date);
    if (isNaN(parsedDate.getTime())) {
      errors.push('Event date must be a valid date.');
    }
  }

  if (!data.start_time) {
    errors.push('Start time is required.');
  }

  if (!data.end_time) {
    errors.push('End time is required.');
  }

  if (!data.period_slot || data.period_slot.trim().length === 0) {
    errors.push('Period / slot information is required.');
  }

  const hasCount = data.participant_count !== undefined && data.participant_count !== null && String(data.participant_count).trim() !== '';
  if (hasCount && !(parseInt(data.participant_count, 10) > 0)) {
    errors.push('Participant count must be a positive integer.');
  }

  const staffName = data.booking_staff_name || data.staff_name;
  if (requireStaff && (!staffName || String(staffName).trim().length === 0)) {
    errors.push('Booking staff name is required.');
  }

  const staffPhone = data.booking_staff_phone || data.staff_phone;
  if (!staffPhone || String(staffPhone).trim().length === 0) {
    if (requireStaff) errors.push('Booking staff phone number is required.');
  } else {
    const cleanPhone = String(staffPhone).replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      errors.push('Booking staff phone number must be a valid 10-digit mobile number.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

module.exports = {
  validateBookingSubmission,
};
