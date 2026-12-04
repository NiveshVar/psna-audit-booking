-- Database Schema for Auditorium Booking Automation System Backend

-- Drop existing tables and types if they exist (for clean setup/reset)
DROP TABLE IF EXISTS push_outbox CASCADE;
DROP TABLE IF EXISTS push_subscriptions CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS booking_history CASCADE;
DROP TABLE IF EXISTS booking_arrangements CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS auditoriums CASCADE;
DROP TABLE IF EXISTS users CASCADE;

DROP TYPE IF EXISTS booking_status CASCADE;
DROP TYPE IF EXISTS user_role CASCADE;

-- Create User Roles ENUM
CREATE TYPE user_role AS ENUM ('HOD', 'DEAN', 'PRINCIPAL', 'ADMIN', 'SUPER_HEAD');

-- Create Booking Status ENUM
CREATE TYPE booking_status AS ENUM (
    'PENDING_DEAN',
    'APPROVED_BY_DEAN',
    'REJECTED_BY_DEAN',
    'PENDING_PRINCIPAL',
    'APPROVED_BY_PRINCIPAL',
    'REJECTED_BY_PRINCIPAL',
    'PENDING_ADMIN',
    'ADMIN_CHECKING',
    'ARRANGEMENTS_CHECKED',
    'CONFIRMED',
    'CANCELLED'
);

-- Departments Table
CREATE TABLE departments (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) UNIQUE NOT NULL,
    name VARCHAR(150) UNIQUE NOT NULL,
    hod_name VARCHAR(150),
    hod_email VARCHAR(150),
    phone VARCHAR(50),
    office VARCHAR(150),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Users Table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(100),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role user_role NOT NULL,
    department VARCHAR(100),
    phone_number VARCHAR(20),
    reset_token VARCHAR(255),
    reset_token_expires TIMESTAMP WITH TIME ZONE,
    reset_attempts INT NOT NULL DEFAULT 0,
    token_version INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Auditoriums Table
CREATE TABLE auditoriums (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    location VARCHAR(150),
    capacity INT NOT NULL,
    facilities JSONB DEFAULT '[]'::jsonb,
    image_url VARCHAR(255),
    admin_name VARCHAR(150),
    admin_email VARCHAR(150),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Bookings Table
CREATE TABLE bookings (
    id SERIAL PRIMARY KEY,
    booking_ref VARCHAR(30) UNIQUE NOT NULL,
    auditorium_id INT NOT NULL REFERENCES auditoriums(id) ON DELETE RESTRICT,
    hod_id INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    event_name VARCHAR(150) NOT NULL,
    event_purpose VARCHAR(255) NOT NULL,
    event_description TEXT,
    department VARCHAR(100) NOT NULL,
    event_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    duration_hours NUMERIC(4,2) NOT NULL,
    period_slot VARCHAR(100) NOT NULL,
    participant_count INT NOT NULL,
    poster_url VARCHAR(255),
    poster_data BYTEA,
    poster_mimetype VARCHAR(100),
    required_arrangements JSONB DEFAULT '[]'::jsonb,
    additional_requirements TEXT,
    status booking_status NOT NULL DEFAULT 'PENDING_DEAN',
    rejection_reason TEXT,
    admin_remarks TEXT,
    dean_id INT REFERENCES users(id),
    dean_action_at TIMESTAMP WITH TIME ZONE,
    principal_id INT REFERENCES users(id),
    principal_action_at TIMESTAMP WITH TIME ZONE,
    admin_id INT REFERENCES users(id),
    admin_action_at TIMESTAMP WITH TIME ZONE,
    booking_staff_name VARCHAR(150),
    booking_staff_phone VARCHAR(50),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Booking Arrangements Table
CREATE TABLE booking_arrangements (
    id SERIAL PRIMARY KEY,
    booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    arrangement_item VARCHAR(100) NOT NULL,
    is_checked BOOLEAN DEFAULT FALSE,
    admin_remarks TEXT,
    checked_by INT REFERENCES users(id),
    checked_at TIMESTAMP WITH TIME ZONE
);

-- Booking History / Audit Trail Table
CREATE TABLE booking_history (
    id SERIAL PRIMARY KEY,
    booking_id INT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    action_by INT NOT NULL REFERENCES users(id),
    action_role user_role NOT NULL,
    action_name VARCHAR(50) NOT NULL,
    previous_status booking_status,
    new_status booking_status NOT NULL,
    comments_or_reason TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for optimal performance and collision checks
CREATE INDEX idx_bookings_auditorium_date_time ON bookings (auditorium_id, event_date, start_time, end_time);
CREATE INDEX idx_bookings_status ON bookings (status);
CREATE INDEX idx_bookings_hod_id ON bookings (hod_id);

-- Notifications Table (Role-Based In-App Inbox & Deep Links)
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    booking_id INT REFERENCES bookings(id) ON DELETE CASCADE,
    booking_ref VARCHAR(30),
    event_type VARCHAR(60) NOT NULL,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    action_url VARCHAR(255) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    dedupe_key VARCHAR(160) UNIQUE NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC, id DESC);
CREATE INDEX idx_notifications_user_unread ON notifications (user_id) WHERE is_read = FALSE;

-- Push Subscriptions Table (VAPID Browser/PWA Push Endpoints)
CREATE TABLE push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent VARCHAR(255),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_push_subscriptions_user_active ON push_subscriptions (user_id) WHERE is_active = TRUE;

-- Push Outbox Table (Transactional Outbox & Retry Queue)
CREATE TABLE push_outbox (
    id SERIAL PRIMARY KEY,
    notification_id INT NOT NULL UNIQUE REFERENCES notifications(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    payload JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_error TEXT,
    sent_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_push_outbox_pending ON push_outbox (next_attempt_at ASC, id ASC) WHERE status IN ('PENDING', 'FAILED');
