process.env.DB_MODE = 'memory';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../server');

let server;
let baseUrl;

function request(method, path, body = null, cookie = '') {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (cookie) {
      headers['Cookie'] = cookie;
    }

    const req = http.request(url, { method, headers }, (res) => {
      let raw = '';
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => {
        const setCookie = res.headers['set-cookie'];
        const nextCookie = setCookie ? setCookie[0].split(';')[0] : cookie;
        let data = raw;
        try {
          data = JSON.parse(raw);
        } catch (_) {}
        resolve({ status: res.statusCode, data, cookie: nextCookie });
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('FR1-FR5 End-to-End Student & Admin Workflow', async () => {
  // 1. Health check
  const health = await request('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.mode, 'memory');

  // 2. Unauthenticated access rejected
  const unauth = await request('GET', '/api/student/records');
  assert.equal(unauth.status, 401);

  // 3. FR1: Student Login (Muhammad Haziq)
  const badLogin = await request('POST', '/api/auth/login', {
    email: 'haziq@student.edu.my',
    password: 'wrongpassword'
  });
  assert.equal(badLogin.status, 401);

  const studentLogin = await request('POST', '/api/auth/login', {
    email: 'haziq@student.edu.my',
    password: 'student123'
  });
  assert.equal(studentLogin.status, 200);
  assert.equal(studentLogin.data.user.role, 'student');
  const studentCookie = studentLogin.cookie;

  // Student cannot access admin routes
  const forbiddenAdmin = await request('GET', '/api/admin/records', null, studentCookie);
  assert.equal(forbiddenAdmin.status, 403);

  // 4. Fetch events and initial records
  const eventsRes = await request('GET', '/api/events', null, studentCookie);
  assert.equal(eventsRes.status, 200);
  assert.equal(eventsRes.data.events.length, 3);

  const initialRecs = await request('GET', '/api/student/records', null, studentCookie);
  assert.equal(initialRecs.status, 200);
  assert.equal(initialRecs.data.records.length, 1); // Seeded record #1 (event 1, Pending)

  // 5. FR2: Create new registration for Event 2 (requires matric_no and phone_number)
  const missingFields = await request('POST', '/api/student/records', { event_id: 2 }, studentCookie);
  assert.equal(missingFields.status, 400);

  const createRes = await request(
    'POST',
    '/api/student/records',
    {
      event_id: 2,
      matric_no: 'D20241110929',
      phone_number: '011-23456789',
      participant_notes: 'Vegetarian meal'
    },
    studentCookie
  );
  assert.equal(createRes.status, 201);
  assert.equal(createRes.data.record.status, 'Pending');
  assert.equal(createRes.data.record.matric_no, 'D20241110929');
  const createdId = createRes.data.record.record_id;

  // Duplicate active registration should be blocked
  const dupRes = await request(
    'POST',
    '/api/student/records',
    { event_id: 2, matric_no: 'D20241110929', phone_number: '011-23456789' },
    studentCookie
  );
  assert.equal(dupRes.status, 409);

  // 6. FR4: Update Pending registration to Event 3
  const updateRes = await request(
    'PUT',
    `/api/student/records/${createdId}`,
    {
      event_id: 3,
      matric_no: 'D20241110929',
      phone_number: '019-9998888',
      participant_notes: 'Updated phone'
    },
    studentCookie
  );
  assert.equal(updateRes.status, 200);
  assert.equal(updateRes.data.record.event_id, 3);
  assert.equal(updateRes.data.record.phone_number, '019-9998888');

  // 7. FR3: Delete Pending registration
  const deleteRes = await request('DELETE', `/api/student/records/${createdId}`, null, studentCookie);
  assert.equal(deleteRes.status, 200);

  // 8. Create another registration so Admin can approve it
  const createForAdmin = await request(
    'POST',
    '/api/student/records',
    { event_id: 2, matric_no: 'D20241110929', phone_number: '011-23456789' },
    studentCookie
  );
  assert.equal(createForAdmin.status, 201);
  const reviewTargetId = createForAdmin.data.record.record_id;

  // Logout student
  const logoutStudent = await request('POST', '/api/auth/logout', null, studentCookie);
  assert.equal(logoutStudent.status, 200);

  // 9. FR1: Admin Login (Dr. Ahmad Razak)
  const adminLogin = await request('POST', '/api/auth/login', {
    email: 'admin.razak@university.edu.my',
    password: 'admin123'
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminCookie = adminLogin.cookie;

  // 10. FR5: Admin views records and approves reviewTargetId
  const adminList = await request('GET', '/api/admin/records?status=Pending', null, adminCookie);
  assert.equal(adminList.status, 200);
  assert.ok(adminList.data.records.some((r) => r.record_id === reviewTargetId));

  const approveRes = await request(
    'PATCH',
    `/api/admin/records/${reviewTargetId}/status`,
    { status: 'Approved' },
    adminCookie
  );
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.record.status, 'Approved');
  assert.equal(approveRes.data.record.admin_id, adminLogin.data.user.id);

  // 11. Student cannot update or delete an Approved record
  const studentRelogin = await request('POST', '/api/auth/login', {
    email: 'haziq@student.edu.my',
    password: 'student123'
  });
  const lockedUpdate = await request(
    'PUT',
    `/api/student/records/${reviewTargetId}`,
    { event_id: 3, matric_no: 'D20241110929', phone_number: '011-23456789' },
    studentRelogin.cookie
  );
  assert.equal(lockedUpdate.status, 400);

  const lockedDelete = await request(
    'DELETE',
    `/api/student/records/${reviewTargetId}`,
    null,
    studentRelogin.cookie
  );
  assert.equal(lockedDelete.status, 400);

  // 12. Student Sign Up validates confirm_password and creates a new student
  const mismatchSignup = await request('POST', '/api/auth/register', {
    full_name: 'Siti Nurhaliza',
    email: 'siti@student.edu.my',
    faculty: 'Faculty of Education',
    password: 'password123',
    confirm_password: 'differentpassword'
  });
  assert.equal(mismatchSignup.status, 400);

  const signupRes = await request('POST', '/api/auth/register', {
    full_name: 'Siti Nurhaliza',
    email: 'siti@student.edu.my',
    faculty: 'Faculty of Education',
    password: 'password123',
    confirm_password: 'password123'
  });
  assert.equal(signupRes.status, 201);
  assert.equal(signupRes.data.user.role, 'student');
});
