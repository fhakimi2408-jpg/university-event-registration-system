# University Event Registration System

**Course:** DES3083 — Software Engineering Process (Group G2)

**Group Name:** Interracial Empire

| Name | Matric Number |
| :--- | :--- |
| MUHAMMAD FAIZ HUSAINI BIN MOHD HASNIN | D20241110929 |
| MUHAMMAD FIRDAUS HAKIMI BIN MOHD ROOHAIZARD | D20241110844 |
| MUHAMMAD HARITH DANIAL BIN MOHD FAISAL | D20241110933 |
| AHMAD MUQRIN BIN BAHARUDDIN | D20241110932 |
| ANIF HAIKAL DANIAL BIN NAZRI | D20241114384 |
| MUHAMMAD YUNUS BIN SAHUL HAMEED | D20241110834 |

**Assigned Software Process Model : Incremental Staged Delivery Model**

![Screenshot of app](public/img/model.png)

**System Description**

The University Event Registration System is a centralized, web-based application designed to replace manual, paper-based, and unstandardized campus event registrations with a structured, automated workflow. It enables students to submit and manage event registration requests online while providing administrators with a dedicated interface to review, verify, and approve or reject those entries.

**Architecture:** 3-Tier Web Application (HTML5/CSS3/JS + Node.js/Express + MySQL `university_event_db`)

---

## Database Schema (`university_event_db`)

This application is built directly on the 4-table MySQL schema in [`database/schema.sql`](database/schema.sql):

- `Student` (`student_id`, `full_name`, `email`, `faculty`, `password_hash`)
- `Administrator` (`admin_id`, `full_name`, `email`, `password_hash`)
- `Event` (`event_id`, `event_name`, `event_date`, `location`, `max_participants`)
- `Record` (`record_id`, `student_id`, `event_id`, `admin_id`, `submission_date`, `status` ENUM `'Pending' | 'Approved' | 'Rejected'`)

---

## Functional Requirements Implemented

- **FR1 (Authentication):** Students and administrators log in and log out using authorised accounts (`Student` & `Administrator` tables), plus student account registration.
- **FR2 (Create Registration):** Students browse campus events and submit a new registration record (initial status: `Pending`).
- **FR3 (Delete Pending Record):** Students can cancel/delete their own `Pending` registration records.
- **FR4 (Update Pending Record):** Students can update their own `Pending` registration records (e.g., switch to another event).
- **FR5 (Administrative Approval):** Administrators view all student submissions, filter by status, and approve or reject `Pending` registrations (recording `admin_id` of the reviewing administrator).

---

## Setup & Running Locally

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure MySQL
1. Start MySQL (e.g., via **Laragon**, **XAMPP**, or **MySQL Workbench**).
2. Copy `.env.example` to `.env` and adjust credentials if needed (defaults match Laragon/XAMPP: `root` with empty password):
   ```bash
   cp .env.example .env
   ```
3. Initialize `university_event_db` and seed dummy data:
   ```bash
   npm run db:init
   ```
   *(Or import `database/schema.sql` directly in MySQL Workbench / phpMyAdmin).*

### 3. Start the Server
```bash
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

> **Quick Preview Without MySQL:**  
> You can also run the app using the built-in in-memory database (seeded with the exact same dummy data):
> ```bash
> npm run start:memory
> ```

---

## Demo Accounts

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Student** | Muhammad Haziq | `haziq@student.edu.my` | `student123` |
| **Student** | Nurul Aina | `aina@student.edu.my` | `student123` |
| **Student** | Tan Wei Ming | `weiming@student.edu.my` | `student123` |
| **Administrator** | Dr. Ahmad Razak | `admin.razak@university.edu.my` | `admin123` |
| **Administrator** | Puan Siti Aminah | `admin.aminah@university.edu.my` | `admin123` |

---

## Running Automated Tests
```bash
npm test
```
