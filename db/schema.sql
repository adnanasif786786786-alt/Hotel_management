CREATE DATABASE IF NOT EXISTS hotel_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hotel_db;

CREATE TABLE IF NOT EXISTS rooms (
  room_number INT PRIMARY KEY,
  room_type   ENUM('STANDARD','DELUXE','SUITE') NOT NULL
);

CREATE TABLE IF NOT EXISTS guests (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(120) NOT NULL,
  phone VARCHAR(30)  NOT NULL,
  email VARCHAR(120) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bookings (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  guest_id     INT NOT NULL,
  room_number  INT NOT NULL,
  check_in     DATE NOT NULL,
  check_out    DATE NOT NULL,
  room_charge  DECIMAL(10,2) NOT NULL,
  addon_charge DECIMAL(10,2) NOT NULL,
  total_amount DECIMAL(10,2) NOT NULL,
  status       ENUM('CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_booking_guest FOREIGN KEY (guest_id) REFERENCES guests(id),
  CONSTRAINT fk_booking_room FOREIGN KEY (room_number) REFERENCES rooms(room_number),
  INDEX idx_booking_room_dates (room_number, check_in, check_out)
);

CREATE TABLE IF NOT EXISTS booking_addons (
  booking_id INT NOT NULL,
  addon      VARCHAR(30) NOT NULL,
  price      DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (booking_id, addon),
  CONSTRAINT fk_addon_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS booking_price_lines (
  booking_id  INT NOT NULL,
  line_no     INT NOT NULL,
  description VARCHAR(255) NOT NULL,
  PRIMARY KEY (booking_id, line_no),
  CONSTRAINT fk_line_booking FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(120) NOT NULL,
  role          ENUM('ADMIN','STAFF') NOT NULL DEFAULT 'STAFF',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id    INT PRIMARY KEY,
  email      VARCHAR(120) NOT NULL DEFAULT '',
  phone      VARCHAR(30)  NOT NULL DEFAULT '',
  job_title  VARCHAR(80)  NOT NULL DEFAULT '',
  avatar     MEDIUMTEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Appearance choices (theme, font, text size, accent) saved per user, so they follow the account.
CREATE TABLE IF NOT EXISTS user_prefs (
  user_id INT PRIMARY KEY,
  theme   VARCHAR(10) NOT NULL DEFAULT 'dark',
  font    VARCHAR(10) NOT NULL DEFAULT 'inter',
  size    VARCHAR(10) NOT NULL DEFAULT 'medium',
  accent  VARCHAR(10) NOT NULL DEFAULT 'indigo',
  CONSTRAINT fk_prefs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key   VARCHAR(60) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL
);

INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
  ('hotel_name', 'HotelRes'),
  ('hotel_tagline', 'Reservation System');

INSERT IGNORE INTO rooms (room_number, room_type) VALUES
  (101, 'STANDARD'), (102, 'STANDARD'),
  (201, 'DELUXE'),   (202, 'DELUXE'),
  (301, 'SUITE'),    (302, 'SUITE');
