/**
  * Time Utilities for Auditorium Booking System
  */

// Convert "10:30 AM", "10:30", "10:30:00" to "HH:MM:SS" 24h format
function normalizeTime(timeStr) {
  if (!timeStr) return null;
  timeStr = timeStr.trim();
  
  // Check if 12-hour AM/PM format
  const ampmMatch = timeStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = ampmMatch[2];
    const seconds = ampmMatch[3] || '00';
    const ampm = ampmMatch[4].toUpperCase();

    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;

    const formattedHours = String(hours).padStart(2, '0');
    return `${formattedHours}:${minutes}:${seconds}`;
  }

  // Check if 24-hour HH:MM or HH:MM:SS format
  const h24Match = timeStr.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24Match) {
    const hours = String(parseInt(h24Match[1], 10)).padStart(2, '0');
    const minutes = h24Match[2];
    const seconds = h24Match[3] || '00';
    return `${hours}:${minutes}:${seconds}`;
  }

  return timeStr; // fallback if already valid format
}

// Calculate duration in hours between two normalized 24-hour time strings
function calculateDurationHours(startTime24, endTime24) {
  const [startH, startM] = startTime24.split(':').map(Number);
  const [endH, endM] = endTime24.split(':').map(Number);

  const startTotalMinutes = startH * 60 + startM;
  const endTotalMinutes = endH * 60 + endM;

  if (endTotalMinutes <= startTotalMinutes) {
    return 0;
  }

  const diffMinutes = endTotalMinutes - startTotalMinutes;
  return parseFloat((diffMinutes / 60).toFixed(2));
}

// Generate unique booking reference e.g., AUD-20260925-8F3A
function generateBookingRef(dateStr) {
  const cleanDate = (dateStr || '').replace(/-/g, '');
  const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `AUD-${cleanDate}-${randomSuffix}`;
}

module.exports = {
  normalizeTime,
  calculateDurationHours,
  generateBookingRef,
};
