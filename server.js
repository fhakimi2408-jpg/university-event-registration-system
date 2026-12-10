require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'upsi-des3083-group-g2-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 2, // 2 hours
      httpOnly: true
    }
  })
);

// Async handler wrapper to surface DB errors consistently
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Auth Middlewares
function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
  }
  next();
}

function requireStudent(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
  }
  if (req.session.user.role !== 'student') {
    return res.status(403).json({ success: false, message: 'Forbidden. Student account required.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
  }
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden. Administrator privileges required.' });
  }
  next();
}

// ==========================================================
// Health Check
// ==========================================================
app.get(
  '/api/health',
  asyncHandler(async (req, res) => {
    const status = await db.healthCheck();
    res.json({ success: true, ...status });
  })
);

// ==========================================================
// Increment 1: Authentication (FR1)
// ==========================================================
app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    const { email, password, role } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    const account = await db.findAccountByEmail(email, role);
    if (!account) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const validPassword = bcrypt.compareSync(String(password), account.password_hash);
    if (!validPassword) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const sessionUser = {
      id: account.id,
      full_name: account.full_name,
      email: account.email,
      faculty: account.faculty || null,
      role: account.role
    };

    req.session.user = sessionUser;
    res.json({ success: true, message: 'Login successful.', user: sessionUser });
  })
);

app.post(
  '/api/auth/register',
  asyncHandler(async (req, res) => {
    const { full_name, email, faculty, password, confirm_password } = req.body || {};
    if (!full_name || !email || !faculty || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required to create a student account.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }
    if (confirm_password !== undefined && String(password) !== String(confirm_password)) {
      return res.status(400).json({ success: false, message: 'Passwords do not match.' });
    }

    const password_hash = bcrypt.hashSync(String(password), 10);
    const result = await db.createStudent({ full_name, email, faculty, password_hash });

    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }

    req.session.user = result.user;
    res.status(201).json({ success: true, message: 'Student account created.', user: result.user });
  })
);

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true, message: 'Logged out successfully.' });
  });
});

app.get('/api/auth/me', (req, res) => {
  if (req.session && req.session.user) {
    return res.json({ success: true, user: req.session.user });
  }
  return res.status(401).json({ success: false, message: 'Not authenticated.' });
});

// ==========================================================
// Public / Authenticated Events Listing
// ==========================================================
app.get(
  '/api/events',
  requireAuth,
  asyncHandler(async (req, res) => {
    const events = await db.getAllEvents();
    res.json({ success: true, events });
  })
);

// ==========================================================
// Increment 2: Student Registration Management (FR2, FR3, FR4)
// ==========================================================
app.get(
  '/api/student/records',
  requireStudent,
  asyncHandler(async (req, res) => {
    const records = await db.getStudentRecords(req.session.user.id);
    res.json({ success: true, records });
  })
);

// FR2: Add event registration record (defaults to Pending)
app.post(
  '/api/student/records',
  requireStudent,
  asyncHandler(async (req, res) => {
    const { event_id, matric_no, phone_number, participant_notes } = req.body || {};
    if (!event_id) {
      return res.status(400).json({ success: false, message: 'Please select an event.' });
    }
    if (!matric_no || !String(matric_no).trim() || !phone_number || !String(phone_number).trim()) {
      return res.status(400).json({ success: false, message: 'Matric number and phone number are required.' });
    }

    const result = await db.createRecord(req.session.user.id, Number(event_id), {
      matric_no,
      phone_number,
      participant_notes
    });
    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }

    res.status(201).json({ success: true, message: 'Event registration submitted.', record: result.record });
  })
);

// FR4: Update Pending registration record
app.put(
  '/api/student/records/:recordId',
  requireStudent,
  asyncHandler(async (req, res) => {
    const { event_id, matric_no, phone_number, participant_notes } = req.body || {};
    if (!event_id) {
      return res.status(400).json({ success: false, message: 'Please select a target event.' });
    }
    if (!matric_no || !String(matric_no).trim() || !phone_number || !String(phone_number).trim()) {
      return res.status(400).json({ success: false, message: 'Matric number and phone number are required.' });
    }

    const result = await db.updatePendingRecord(
      Number(req.params.recordId),
      req.session.user.id,
      Number(event_id),
      { matric_no, phone_number, participant_notes }
    );
    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }

    res.json({ success: true, message: 'Pending registration updated.', record: result.record });
  })
);

// FR3: Delete Pending registration record
app.delete(
  '/api/student/records/:recordId',
  requireStudent,
  asyncHandler(async (req, res) => {
    const result = await db.deletePendingRecord(Number(req.params.recordId), req.session.user.id);
    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }

    res.json({ success: true, message: 'Pending registration deleted.' });
  })
);

// ==========================================================
// Increment 3: Administrative Approval / Rejection (FR5)
// ==========================================================
app.get(
  '/api/admin/records',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const status = req.query.status || '';
    const records = await db.getAllRecordsForAdmin(status);
    res.json({ success: true, records });
  })
);

app.patch(
  '/api/admin/records/:recordId/status',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { status } = req.body || {};
    const result = await db.reviewRecord(Number(req.params.recordId), req.session.user.id, status);
    if (!result.success) {
      return res.status(result.statusCode || 400).json({ success: false, message: result.message });
    }

    res.json({ success: true, message: `Registration marked as ${status}.`, record: result.record });
  })
);

// Global error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    success: false,
    message: db.mode === 'mysql' ? 'Database or server error. Verify MySQL is running and university_event_db exists.' : 'Internal server error.'
  });
});

// Fallback for non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  db.ensureReady()
    .then(() => {
      app.listen(PORT, () => {
        console.log('=====================================================');
        console.log(' University Event Registration System (Team G2)');
        console.log(` Database Mode : ${db.mode.toUpperCase()}`);
        console.log(` Server URL    : http://localhost:${PORT}`);
        console.log('=====================================================');
      });
    })
    .catch((err) => {
      const detail =
        err.message ||
        err.code ||
        (err.errors && err.errors.map((e) => e.message || e.code).join('; ')) ||
        String(err);
      console.error('MySQL connection failed:', detail);
      console.error('Make sure Laragon MySQL is started on port 3306, or run "npm run start:memory" for offline mode.');
      process.exit(1);
    });
}

module.exports = app;
