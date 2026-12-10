-- ==========================================================
-- Database (Team G2 - University Event Registration System)
-- ==========================================================

CREATE DATABASE IF NOT EXISTS university_event_db;
USE university_event_db;

-- 1. Table Student
CREATE TABLE IF NOT EXISTS Student (
    student_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    faculty VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

-- 2. Table Administrator
CREATE TABLE IF NOT EXISTS Administrator (
    admin_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

-- 3. Table Event
CREATE TABLE IF NOT EXISTS Event (
    event_id INT AUTO_INCREMENT PRIMARY KEY,
    event_name VARCHAR(150) NOT NULL,
    event_date DATE NOT NULL,
    location VARCHAR(150) NOT NULL,
    max_participants INT NOT NULL
) ENGINE=InnoDB;

-- 4. Table Record
CREATE TABLE IF NOT EXISTS Record (
    record_id INT AUTO_INCREMENT PRIMARY KEY,
    student_id INT NOT NULL,
    event_id INT NOT NULL,
    admin_id INT NULL,
    matric_no VARCHAR(30) NULL,
    phone_number VARCHAR(30) NULL,
    participant_notes VARCHAR(255) NULL,
    submission_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',

    CONSTRAINT fk_record_student
        FOREIGN KEY (student_id) REFERENCES Student(student_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_record_event
        FOREIGN KEY (event_id) REFERENCES Event(event_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_record_admin
        FOREIGN KEY (admin_id) REFERENCES Administrator(admin_id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ==========================================================
-- Dummy data for testing
-- Admin password   : admin123
-- Student password : student123
-- ==========================================================

INSERT IGNORE INTO Administrator (admin_id, full_name, email, password_hash) VALUES
(1, 'Dr. Ahmad Razak', 'admin.razak@university.edu.my', '$2a$10$3/e01lJ.JSF0.z/EA2HflObC25Gbwk8a6novmVp/VSKCK.kwz68r.'),
(2, 'Puan Siti Aminah', 'admin.aminah@university.edu.my', '$2a$10$3/e01lJ.JSF0.z/EA2HflObC25Gbwk8a6novmVp/VSKCK.kwz68r.');

INSERT IGNORE INTO Student (student_id, full_name, email, faculty, password_hash) VALUES
(1, 'Muhammad Haziq', 'haziq@student.edu.my', 'Faculty of Computing', '$2a$10$KU2SCoYdaoNykYJ98ajWh.lv6ti2AXyVLek9l/QtS7aqI0Y00vo0G'),
(2, 'Nurul Aina', 'aina@student.edu.my', 'Faculty of Engineering', '$2a$10$KU2SCoYdaoNykYJ98ajWh.lv6ti2AXyVLek9l/QtS7aqI0Y00vo0G'),
(3, 'Tan Wei Ming', 'weiming@student.edu.my', 'Faculty of Business', '$2a$10$KU2SCoYdaoNykYJ98ajWh.lv6ti2AXyVLek9l/QtS7aqI0Y00vo0G');

INSERT IGNORE INTO Event (event_id, event_name, event_date, location, max_participants) VALUES
(1, 'Campus Tech Hackathon 2026', '2026-12-20', 'Dewan Canselor', 150),
(2, 'Career & Internship Fair', '2027-01-10', 'Main Concourse Hall', 300),
(3, 'AI & Web Development Workshop', '2027-01-18', 'Computer Lab 3, Block B', 40);

INSERT IGNORE INTO Record (record_id, student_id, event_id, admin_id, matric_no, phone_number, participant_notes, status) VALUES
(1, 1, 1, NULL, 'D20241110929', '011-23456789', 'Web development track', 'Pending'),
(2, 2, 1, 1, 'D20241110834', '012-34567890', 'No dietary restrictions', 'Approved'),
(3, 3, 3, 2, 'D20241110844', '013-98765432', 'Bringing own laptop', 'Rejected');
