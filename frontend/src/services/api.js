/**
 * Centralized API Client for Auditorium Booking System
 * Connects Frontend seamlessly to Express + PostgreSQL Backend
 */

const API_BASE = '/api';

/**
 * Get the stored JWT token from localStorage
 */
export function getAuthToken() {
  return localStorage.getItem('auditoria_jwt_token') || null;
}

/**
 * Set or clear JWT token in localStorage
 */
export function setAuthToken(token) {
  if (token) {
    localStorage.setItem('auditoria_jwt_token', token);
  } else {
    localStorage.removeItem('auditoria_jwt_token');
  }
}

/**
 * Decode JWT payload safely without side effects. Returns payload object or null.
 */
export function getDecodedToken(token = getAuthToken()) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Decode JWT role claim without side effects. Returns uppercase role or null.
 */
export function getTokenRole(token = getAuthToken()) {
  const payload = getDecodedToken(token);
  return payload?.role ? String(payload.role).toUpperCase().trim() : null;
}

/**
 * Check whether a JWT token is missing, malformed, or past its exp timestamp.
 */
export function isTokenExpired(token = getAuthToken()) {
  const payload = getDecodedToken(token);
  if (!payload) return true;
  if (typeof payload.exp === 'number') {
    return payload.exp * 1000 <= Date.now();
  }
  return false;
}

/**
 * Generic fetch wrapper with automatic JWT Authorization header and error handling
 */
async function request(endpoint, options = {}) {
  const { token: explicitToken, ...fetchOptions } = options;
  const url = `${API_BASE}${endpoint}`;
  const token = explicitToken !== undefined ? explicitToken : getAuthToken();

  const headers = {
    ...(fetchOptions.headers || {}),
  };

  // Attach JWT token if available
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Do not set Content-Type for FormData as browser sets it with boundary
  if (!(fetchOptions.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers,
    });

    // Sliding session: the server sends a renewed token while the user stays active. Only adopt it if
    // the stored token is still the one this request used (another tab may have signed in as someone else).
    const refreshedToken = response.headers.get('X-Refreshed-Token');
    if (refreshedToken && token && getAuthToken() === token) {
      setAuthToken(refreshedToken);
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      // Only a rejection of the token this browser is signed in with right now ends the session.
      // A late answer to a request made with an older token (e.g. unlinking the previous session's
      // notifications while signing in) must not sign out the account that just signed in.
      if (
        response.status === 401 &&
        token &&
        getAuthToken() === token &&
        !String(endpoint || '').startsWith('/auth/login')
      ) {
        window.dispatchEvent(new CustomEvent('auditoria_session_expired'));
      }
      const errorMsg = data.message || data.error || `HTTP error ${response.status}`;
      const err = new Error(errorMsg);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw error;
    }
    console.error(`[API Error] ${fetchOptions.method || 'GET'} ${endpoint}:`, error);
    throw error;
  }
}

export const api = {
  // ----------------------------------------------------
  // Authentication Endpoints
  // ----------------------------------------------------
  auth: {
    login: async (identifier, password, role, options = {}) => {
      const { autoStoreToken = true, signal } = options;
      const data = await request('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: identifier, username: identifier, password, role }),
        token: null,
        signal,
      });
      if (data.token && autoStoreToken) {
        setAuthToken(data.token);
      }
      return data;
    },

    register: async (userData) => {
      return request('/auth/register', {
        method: 'POST',
        body: JSON.stringify(userData),
      });
    },

    getMe: async () => {
      return request('/auth/me');
    },

    updateProfile: async (profileData) => {
      return request('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(profileData),
      });
    },

    changePassword: async (passwordPayload) => {
      return request('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(passwordPayload),
      });
    },

    forgotPassword: async (email) => {
      return request('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
        token: null,
      });
    },

    resetPassword: async ({ email, otp, new_password }) => {
      return request('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, otp, new_password }),
        token: null,
      });
    },

    logout: () => {
      setAuthToken(null);
    },
  },

  // ----------------------------------------------------
  // Auditoriums Endpoints
  // ----------------------------------------------------
  auditoriums: {
    getAll: async () => {
      return request('/auditoriums');
    },

    getById: async (id) => {
      return request(`/auditoriums/${id}`);
    },

    create: async (data) => {
      return request('/auditoriums', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },

    update: async (id, data) => {
      return request(`/auditoriums/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    },

    updateImage: async (id, fileOrFormData) => {
      let body = fileOrFormData;
      if (fileOrFormData instanceof File) {
        body = new FormData();
        body.append('image', fileOrFormData);
      }
      return request(`/auditoriums/${id}/image`, {
        method: 'POST',
        body,
      });
    },
  },

  // ----------------------------------------------------
  // Bookings & Availability Endpoints
  // ----------------------------------------------------
  bookings: {
    checkAvailability: async ({ auditorium_id, auditorium_name, event_date, start_time, end_time }) => {
      return request('/bookings/check-availability', {
        method: 'POST',
        body: JSON.stringify({
          auditorium_id,
          auditorium_name,
          event_date,
          start_time,
          end_time,
        }),
      });
    },

    create: async (bookingPayload) => {
      // If bookingPayload is FormData (contains poster image file)
      if (bookingPayload instanceof FormData) {
        return request('/bookings', {
          method: 'POST',
          body: bookingPayload,
        });
      }

      // JSON payload
      return request('/bookings', {
        method: 'POST',
        body: JSON.stringify(bookingPayload),
      });
    },

    getMyRequests: async (options = {}) => {
      return request('/bookings/my-requests', options);
    },

    getOverallBookings: async (options = {}) => {
      return request('/bookings/overall-bookings', options);
    },

    getById: async (id) => {
      return request(`/bookings/${id}`);
    },


    cancel: async (id, reason = 'Withdrawn by requester.') => {
      return request(`/bookings/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
    },

    // Signed letters are private, so they are fetched with the session token and opened as a blob
    openLetter: async (id) => {
      const win = window.open('', '_blank')
      try {
        const res = await fetch(`${API_BASE}/bookings/${id}/letter`, {
          headers: { Authorization: `Bearer ${getAuthToken()}` },
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.message || 'Unable to open the letter.')
        }
        const blobUrl = URL.createObjectURL(await res.blob())
        if (win) win.location.href = blobUrl
        else window.location.href = blobUrl
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
      } catch (err) {
        if (win) win.close()
        throw err
      }
    },
  },

  // ----------------------------------------------------
  // Dean Approval Workflow Endpoints
  // ----------------------------------------------------
  dean: {
    getPending: async (options = {}) => {
      return request('/dean/pending', options);
    },

    getHistory: async (options = {}) => {
      return request('/dean/history', options);
    },

    approve: async (bookingId, comments = 'Approved by Dean.') => {
      return request(`/dean/bookings/${bookingId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ comments }),
      });
    },

    reject: async (bookingId, rejection_reason) => {
      return request(`/dean/bookings/${bookingId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejection_reason }),
      });
    },
  },

  // ----------------------------------------------------
  // Campus-wide overview (Principal, Management, Dean, Hall Admin)
  // ----------------------------------------------------
  oversight: {
    getAllBookings: async (options = {}) => {
      return request('/oversight/bookings', options);
    },
  },

  // ----------------------------------------------------
  // No-show reports (Hall Admin / Technician raise, Dean forwards)
  // ----------------------------------------------------
  reports: {
    list: async (options = {}) => {
      return request('/reports', options);
    },
    create: async (bookingId, remarks = '') => {
      return request('/reports', {
        method: 'POST',
        body: JSON.stringify({ booking_id: bookingId, remarks }),
      });
    },
    forward: async (reportId, dean_remarks = '') => {
      return request(`/reports/${reportId}/forward`, {
        method: 'POST',
        body: JSON.stringify({ dean_remarks }),
      });
    },
    cancel: async (reportId, reason = '') => {
      return request(`/reports/${reportId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
    },
  },

  // ----------------------------------------------------
  // Public availability (no sign-in) and downloads
  // ----------------------------------------------------
  public: {
    availability: async ({ auditoriumId, from, to } = {}) => {
      const qs = new URLSearchParams({ auditorium_id: String(auditoriumId) })
      if (from) qs.set('from', from)
      if (to) qs.set('to', to)
      return request(`/public/availability?${qs.toString()}`, { token: null })
    },
  },

  exports: {
    bookings: async (filters = {}) => {
      const qs = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '' && v !== 'ALL') qs.set(k, String(v))
      })
      return request(`/exports/bookings${qs.toString() ? `?${qs.toString()}` : ''}`)
    },
  },

  // ----------------------------------------------------
  // Full backup (Dean and Hall Admin)
  // ----------------------------------------------------
  backup: {
    status: async (options = {}) => {
      return request('/backup/status', options);
    },
    // Starts the download through a one-time link, so a large file streams straight to disk
    download: async () => {
      const res = await request('/backup/ticket', { method: 'POST' });
      const ticket = res?.data?.ticket;
      if (!ticket) throw new Error('Could not start the backup download.');
      const a = document.createElement('a');
      a.href = `${API_BASE}/backup/download?ticket=${encodeURIComponent(ticket)}`;
      a.rel = 'noopener';
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    },
  },

  // ----------------------------------------------------
  // Technician
  // ----------------------------------------------------
  technician: {
    getAssignments: async (options = {}) => {
      return request('/technician/assignments', options);
    },
  },

  // ----------------------------------------------------
  // Hall Admin / Auditorium Head Endpoints
  // ----------------------------------------------------
  admin: {
    getPending: async (options = {}) => {
      return request('/admin/pending', options);
    },

    getEventHistory: async (queryParams = {}, options = {}) => {
      const params = new URLSearchParams();
      Object.keys(queryParams).forEach((key) => {
        if (queryParams[key]) params.append(key, queryParams[key]);
      });
      const queryString = params.toString();
      return request(`/admin/event-history${queryString ? `?${queryString}` : ''}`, options);
    },

    getBookingById: async (bookingId) => {
      return request(`/admin/bookings/${bookingId}`);
    },

    verifyClash: async (bookingId) => {
      return request(`/admin/bookings/${bookingId}/verify-clash`, {
        method: 'POST',
      });
    },

    updateArrangements: async (bookingId, arrangements = [], admin_remarks = '') => {
      return request(`/admin/bookings/${bookingId}/check`, {
        method: 'POST',
        body: JSON.stringify({ arrangements, admin_remarks }),
      });
    },

    confirm: async (bookingId, admin_remarks = 'Confirmed by Admin.', extraData = {}) => {
      const payload = typeof admin_remarks === 'object' 
        ? { admin_remarks: 'Confirmed by Admin.', ...admin_remarks }
        : { admin_remarks, ...extraData };
      return request(`/admin/bookings/${bookingId}/confirm`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    cancel: async (bookingId, cancellation_reason = 'Cancelled by Administrator.') => {
      return request(`/admin/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ cancellation_reason }),
      });
    },

    getSchedule: async (params = {}, options = {}) => {
      const queryParams = new URLSearchParams(params).toString();
      return request(`/admin/schedule${queryParams ? `?${queryParams}` : ''}`, options);
    },
  },

  // ----------------------------------------------------
  // Super Head Staff Management Endpoints (PostgreSQL)
  // ----------------------------------------------------
  staff: {
    getAll: async () => {
      return request('/staff');
    },

    saveHod: async (payload) => {
      return request('/staff/hod', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    addDean: async (payload) => {
      return request('/staff/dean/add', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    saveDean: async (payload) => {
      return request('/staff/dean', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    addPrincipal: async (payload) => {
      return request('/staff/principal/add', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    savePrincipal: async (payload) => {
      return request('/staff/principal', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    addHallAdmin: async (payload) => {
      return request('/staff/hall-admin/add', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    saveHallAdmin: async (payload) => {
      return request('/staff/hall-admin', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    addManagement: async (payload) => {
      return request('/staff/management/add', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    saveManagement: async (payload) => {
      return request('/staff/management', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    getTechnicians: async () => {
      return request('/staff/technicians');
    },

    addTechnician: async (payload) => {
      return request('/staff/technicians/add', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    saveTechnician: async (payload) => {
      return request('/staff/technicians', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    updateTechnician: async (id, payload) => {
      return request(`/staff/technicians/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
  },

  superHead: {
    getTechnicians: async () => {
      return request('/super-head/technicians');
    },

    addTechnician: async (payload) => {
      return request('/super-head/technicians', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    updateTechnician: async (id, payload) => {
      return request(`/super-head/technicians/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
  },

  // ----------------------------------------------------
  // Notifications & Web Push Endpoints
  // ----------------------------------------------------
  notifications: {
    list: async ({ limit = 30, offset = 0, unreadOnly = false } = {}, options = {}) => {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
        ...(unreadOnly ? { unreadOnly: 'true' } : {}),
      });
      return request(`/notifications?${params.toString()}`, options);
    },

    markRead: async (notificationId, options = {}) => {
      return request(`/notifications/${notificationId}/read`, {
        method: 'PATCH',
        ...options,
      });
    },

    markAllRead: async (options = {}) => {
      return request('/notifications/read-all', {
        method: 'PATCH',
        ...options,
      });
    },
  },

  push: {
    getVapidPublicKey: async (options = {}) => {
      return request('/push/vapid-public-key', options);
    },

    subscribe: async (subscription, options = {}) => {
      return request('/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription }),
        ...options,
      });
    },

    unsubscribe: async (endpoint, options = {}) => {
      return request('/push/unsubscribe', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint }),
        ...options,
      });
    },
  },

  // ----------------------------------------------------
  // Health & System
  // ----------------------------------------------------
  health: async () => {
    return request('/health');
  },
};

export default api;
