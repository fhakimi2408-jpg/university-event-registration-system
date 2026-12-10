const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const DB_MODE = (process.env.DB_MODE || 'mysql').toLowerCase();

// ==========================================================
// In-Memory Store (matches university_event_db schema 1:1)
// Used when DB_MODE=memory for offline testing/preview
// ==========================================================
function createMemoryStore() {
  const adminHash = bcrypt.hashSync('admin123', 10);
  const studentHash = bcrypt.hashSync('student123', 10);

  const state = {
    Administrator: [
      { admin_id: 1, full_name: 'Dr. Ahmad Razak', email: 'admin.razak@university.edu.my', password_hash: adminHash },
      { admin_id: 2, full_name: 'Puan Siti Aminah', email: 'admin.aminah@university.edu.my', password_hash: adminHash }
    ],
    Student: [
      { student_id: 1, full_name: 'Muhammad Haziq', email: 'haziq@student.edu.my', faculty: 'Faculty of Computing', password_hash: studentHash },
      { student_id: 2, full_name: 'Nurul Aina', email: 'aina@student.edu.my', faculty: 'Faculty of Engineering', password_hash: studentHash },
      { student_id: 3, full_name: 'Tan Wei Ming', email: 'weiming@student.edu.my', faculty: 'Faculty of Business', password_hash: studentHash }
    ],
    Event: [
      { event_id: 1, event_name: 'Campus Tech Hackathon 2026', event_date: '2026-12-20', location: 'Dewan Canselor', max_participants: 150 },
      { event_id: 2, event_name: 'Career & Internship Fair', event_date: '2027-01-10', location: 'Main Concourse Hall', max_participants: 300 },
      { event_id: 3, event_name: 'AI & Web Development Workshop', event_date: '2027-01-18', location: 'Computer Lab 3, Block B', max_participants: 40 }
    ],
    Record: [
      { record_id: 1, student_id: 1, event_id: 1, admin_id: null, matric_no: 'D20241110929', phone_number: '011-23456789', participant_notes: 'Web development track', submission_date: new Date('2026-12-09T10:00:00Z').toISOString(), status: 'Pending' },
      { record_id: 2, student_id: 2, event_id: 1, admin_id: 1, matric_no: 'D20241110834', phone_number: '012-34567890', participant_notes: 'No dietary restrictions', submission_date: new Date('2026-12-09T09:00:00Z').toISOString(), status: 'Approved' },
      { record_id: 3, student_id: 3, event_id: 3, admin_id: 2, matric_no: 'D20241110844', phone_number: '013-98765432', participant_notes: 'Bringing own laptop', submission_date: new Date('2026-12-09T08:30:00Z').toISOString(), status: 'Rejected' }
    ]
  };

  const countApproved = (eventId) =>
    state.Record.filter((r) => r.event_id === Number(eventId) && r.status === 'Approved').length;

  return {
    mode: 'memory',

    async ensureReady() {
      return true;
    },

    async healthCheck() {
      return { ok: true, mode: 'memory' };
    },

    async findAccountByEmail(email, preferredRole) {
      const target = String(email || '').trim().toLowerCase();
      const findAdmin = () => {
        const a = state.Administrator.find((x) => x.email.toLowerCase() === target);
        return a ? { id: a.admin_id, full_name: a.full_name, email: a.email, password_hash: a.password_hash, role: 'admin' } : null;
      };
      const findStudent = () => {
        const s = state.Student.find((x) => x.email.toLowerCase() === target);
        return s ? { id: s.student_id, full_name: s.full_name, email: s.email, faculty: s.faculty, password_hash: s.password_hash, role: 'student' } : null;
      };

      if (preferredRole === 'admin') return findAdmin();
      if (preferredRole === 'student') return findStudent();
      return findAdmin() || findStudent();
    },

    async createStudent({ full_name, email, faculty, password_hash }) {
      const normalized = email.trim().toLowerCase();
      const dupStudent = state.Student.some((s) => s.email.toLowerCase() === normalized);
      const dupAdmin = state.Administrator.some((a) => a.email.toLowerCase() === normalized);
      if (dupStudent || dupAdmin) {
        return { success: false, statusCode: 409, message: 'Email is already registered.' };
      }

      const nextId = state.Student.length ? Math.max(...state.Student.map((s) => s.student_id)) + 1 : 1;
      const newStudent = {
        student_id: nextId,
        full_name: full_name.trim(),
        email: normalized,
        faculty: faculty.trim(),
        password_hash
      };
      state.Student.push(newStudent);
      return {
        success: true,
        user: {
          id: newStudent.student_id,
          full_name: newStudent.full_name,
          email: newStudent.email,
          faculty: newStudent.faculty,
          role: 'student'
        }
      };
    },

    async getAllEvents() {
      return state.Event.map((ev) => ({
        ...ev,
        approved_count: countApproved(ev.event_id),
        pending_count: state.Record.filter((r) => r.event_id === ev.event_id && r.status === 'Pending').length
      }));
    },

    async getStudentRecords(studentId) {
      return state.Record
        .filter((r) => r.student_id === Number(studentId))
        .map((r) => {
          const ev = state.Event.find((e) => e.event_id === r.event_id) || {};
          const adm = r.admin_id ? state.Administrator.find((a) => a.admin_id === r.admin_id) : null;
          return {
            ...r,
            event_name: ev.event_name || 'Unknown Event',
            event_date: ev.event_date || '',
            location: ev.location || '',
            max_participants: ev.max_participants || 0,
            reviewed_by_name: adm ? adm.full_name : null
          };
        })
        .sort((a, b) => new Date(b.submission_date) - new Date(a.submission_date) || b.record_id - a.record_id);
    },

    async createRecord(studentId, eventId, details = {}) {
      const ev = state.Event.find((e) => e.event_id === Number(eventId));
      if (!ev) return { success: false, statusCode: 404, message: 'Selected event not found.' };

      const existing = state.Record.find(
        (r) => r.student_id === Number(studentId) && r.event_id === Number(eventId) && (r.status === 'Pending' || r.status === 'Approved')
      );
      if (existing) {
        return { success: false, statusCode: 409, message: `You already have a ${existing.status} registration for this event.` };
      }

      if (countApproved(ev.event_id) >= ev.max_participants) {
        return { success: false, statusCode: 400, message: 'Event has reached maximum participant capacity.' };
      }

      const nextId = state.Record.length ? Math.max(...state.Record.map((r) => r.record_id)) + 1 : 1;
      const newRec = {
        record_id: nextId,
        student_id: Number(studentId),
        event_id: Number(eventId),
        admin_id: null,
        matric_no: String(details.matric_no || '').trim() || null,
        phone_number: String(details.phone_number || '').trim() || null,
        participant_notes: String(details.participant_notes || '').trim() || null,
        submission_date: new Date().toISOString(),
        status: 'Pending'
      };
      state.Record.push(newRec);
      return { success: true, record: newRec };
    },

    async updatePendingRecord(recordId, studentId, newEventId, details = {}) {
      const rec = state.Record.find((r) => r.record_id === Number(recordId) && r.student_id === Number(studentId));
      if (!rec) return { success: false, statusCode: 404, message: 'Registration record not found.' };
      if (rec.status !== 'Pending') {
        return { success: false, statusCode: 400, message: 'Only Pending registrations can be updated.' };
      }

      const ev = state.Event.find((e) => e.event_id === Number(newEventId));
      if (!ev) return { success: false, statusCode: 404, message: 'Target event not found.' };

      const dup = state.Record.find(
        (r) =>
          r.record_id !== rec.record_id &&
          r.student_id === Number(studentId) &&
          r.event_id === Number(newEventId) &&
          (r.status === 'Pending' || r.status === 'Approved')
      );
      if (dup) {
        return { success: false, statusCode: 409, message: `You already have a ${dup.status} registration for that event.` };
      }

      if (countApproved(ev.event_id) >= ev.max_participants) {
        return { success: false, statusCode: 400, message: 'Target event has reached maximum participant capacity.' };
      }

      rec.event_id = Number(newEventId);
      if (details.matric_no !== undefined) rec.matric_no = String(details.matric_no).trim() || null;
      if (details.phone_number !== undefined) rec.phone_number = String(details.phone_number).trim() || null;
      if (details.participant_notes !== undefined) rec.participant_notes = String(details.participant_notes).trim() || null;
      rec.submission_date = new Date().toISOString();
      return { success: true, record: rec };
    },

    async deletePendingRecord(recordId, studentId) {
      const idx = state.Record.findIndex((r) => r.record_id === Number(recordId) && r.student_id === Number(studentId));
      if (idx === -1) return { success: false, statusCode: 404, message: 'Registration record not found.' };
      if (state.Record[idx].status !== 'Pending') {
        return { success: false, statusCode: 400, message: 'Only Pending registrations can be deleted.' };
      }
      state.Record.splice(idx, 1);
      return { success: true };
    },

    async getAllRecordsForAdmin(statusFilter) {
      let list = state.Record;
      if (statusFilter && ['Pending', 'Approved', 'Rejected'].includes(statusFilter)) {
        list = list.filter((r) => r.status === statusFilter);
      }
      return list
        .map((r) => {
          const st = state.Student.find((s) => s.student_id === r.student_id) || {};
          const ev = state.Event.find((e) => e.event_id === r.event_id) || {};
          const adm = r.admin_id ? state.Administrator.find((a) => a.admin_id === r.admin_id) : null;
          return {
            ...r,
            student_name: st.full_name || 'Unknown Student',
            student_email: st.email || '',
            student_faculty: st.faculty || '',
            event_name: ev.event_name || 'Unknown Event',
            event_date: ev.event_date || '',
            location: ev.location || '',
            max_participants: ev.max_participants || 0,
            reviewed_by_name: adm ? adm.full_name : null
          };
        })
        .sort((a, b) => new Date(b.submission_date) - new Date(a.submission_date) || b.record_id - a.record_id);
    },

    async reviewRecord(recordId, adminId, newStatus) {
      if (!['Approved', 'Rejected'].includes(newStatus)) {
        return { success: false, statusCode: 400, message: 'Status must be Approved or Rejected.' };
      }
      const rec = state.Record.find((r) => r.record_id === Number(recordId));
      if (!rec) return { success: false, statusCode: 404, message: 'Registration record not found.' };

      if (newStatus === 'Approved' && rec.status !== 'Approved') {
        const ev = state.Event.find((e) => e.event_id === rec.event_id);
        if (ev && countApproved(ev.event_id) >= ev.max_participants) {
          return { success: false, statusCode: 400, message: 'Cannot approve: event has reached maximum capacity.' };
        }
      }

      rec.status = newStatus;
      rec.admin_id = Number(adminId);
      return { success: true, record: rec };
    }
  };
}

// ==========================================================
// MySQL Pool Store (university_event_db)
// ==========================================================
function createMySqlStore() {
  const dbConfig = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'university_event_db'
  };

  const pool = mysql.createPool({
    ...dbConfig,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true
  });

  async function getApprovedCount(eventId) {
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM Record WHERE event_id = ? AND status = 'Approved'`,
      [eventId]
    );
    return Number(rows[0].cnt || 0);
  }

  return {
    mode: 'mysql',

    async ensureReady() {
      const bootstrap = await mysql.createConnection({
        host: dbConfig.host,
        port: dbConfig.port,
        user: dbConfig.user,
        password: dbConfig.password,
        multipleStatements: true
      });
      try {
        await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\``);
        const [tables] = await bootstrap.query(
          `SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = ? AND table_name = 'Student'`,
          [dbConfig.database]
        );
        if (Number(tables[0].cnt) === 0) {
          const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
          await bootstrap.query(schemaSql);
          console.log(`Initialized MySQL database "${dbConfig.database}" from database/schema.sql.`);
        } else {
          const [cols] = await bootstrap.query(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Record'`,
            [dbConfig.database]
          );
          const colNames = new Set(cols.map((c) => c.COLUMN_NAME));
          const extraCols = [
            ['matric_no', 'VARCHAR(30) NULL'],
            ['phone_number', 'VARCHAR(30) NULL'],
            ['participant_notes', 'VARCHAR(255) NULL']
          ];
          for (const [col, def] of extraCols) {
            if (!colNames.has(col)) {
              await bootstrap.query(`ALTER TABLE \`${dbConfig.database}\`.Record ADD COLUMN ${col} ${def}`);
            }
          }
        }
      } finally {
        await bootstrap.end();
      }
    },

    async healthCheck() {
      await pool.query('SELECT 1');
      return { ok: true, mode: 'mysql' };
    },

    async findAccountByEmail(email, preferredRole) {
      const target = String(email || '').trim().toLowerCase();

      const queryAdmin = async () => {
        const [rows] = await pool.execute(
          `SELECT admin_id AS id, full_name, email, password_hash FROM Administrator WHERE LOWER(email) = ? LIMIT 1`,
          [target]
        );
        return rows[0] ? { ...rows[0], role: 'admin' } : null;
      };

      const queryStudent = async () => {
        const [rows] = await pool.execute(
          `SELECT student_id AS id, full_name, email, faculty, password_hash FROM Student WHERE LOWER(email) = ? LIMIT 1`,
          [target]
        );
        return rows[0] ? { ...rows[0], role: 'student' } : null;
      };

      if (preferredRole === 'admin') return queryAdmin();
      if (preferredRole === 'student') return queryStudent();
      return (await queryAdmin()) || (await queryStudent());
    },

    async createStudent({ full_name, email, faculty, password_hash }) {
      const normalized = email.trim().toLowerCase();
      const [existingS] = await pool.execute(`SELECT student_id FROM Student WHERE LOWER(email) = ? LIMIT 1`, [normalized]);
      const [existingA] = await pool.execute(`SELECT admin_id FROM Administrator WHERE LOWER(email) = ? LIMIT 1`, [normalized]);
      if (existingS.length > 0 || existingA.length > 0) {
        return { success: false, statusCode: 409, message: 'Email is already registered.' };
      }

      const [result] = await pool.execute(
        `INSERT INTO Student (full_name, email, faculty, password_hash) VALUES (?, ?, ?, ?)`,
        [full_name.trim(), normalized, faculty.trim(), password_hash]
      );

      return {
        success: true,
        user: {
          id: result.insertId,
          full_name: full_name.trim(),
          email: normalized,
          faculty: faculty.trim(),
          role: 'student'
        }
      };
    },

    async getAllEvents() {
      const [rows] = await pool.execute(`
        SELECT 
          e.event_id,
          e.event_name,
          e.event_date,
          e.location,
          e.max_participants,
          COALESCE(SUM(CASE WHEN r.status = 'Approved' THEN 1 ELSE 0 END), 0) AS approved_count,
          COALESCE(SUM(CASE WHEN r.status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_count
        FROM Event e
        LEFT JOIN Record r ON e.event_id = r.event_id
        GROUP BY e.event_id, e.event_name, e.event_date, e.location, e.max_participants
        ORDER BY e.event_date ASC, e.event_id ASC
      `);
      return rows.map((r) => ({
        ...r,
        approved_count: Number(r.approved_count),
        pending_count: Number(r.pending_count)
      }));
    },

    async getStudentRecords(studentId) {
      const [rows] = await pool.execute(
        `
        SELECT 
          r.record_id,
          r.student_id,
          r.event_id,
          r.admin_id,
          r.matric_no,
          r.phone_number,
          r.participant_notes,
          r.submission_date,
          r.status,
          e.event_name,
          e.event_date,
          e.location,
          e.max_participants,
          a.full_name AS reviewed_by_name
        FROM Record r
        INNER JOIN Event e ON r.event_id = e.event_id
        LEFT JOIN Administrator a ON r.admin_id = a.admin_id
        WHERE r.student_id = ?
        ORDER BY r.submission_date DESC, r.record_id DESC
        `,
        [studentId]
      );
      return rows;
    },

    async createRecord(studentId, eventId, details = {}) {
      const [evRows] = await pool.execute(`SELECT * FROM Event WHERE event_id = ? LIMIT 1`, [eventId]);
      if (evRows.length === 0) {
        return { success: false, statusCode: 404, message: 'Selected event not found.' };
      }
      const ev = evRows[0];

      const [dupRows] = await pool.execute(
        `SELECT status FROM Record WHERE student_id = ? AND event_id = ? AND status IN ('Pending', 'Approved') LIMIT 1`,
        [studentId, eventId]
      );
      if (dupRows.length > 0) {
        return { success: false, statusCode: 409, message: `You already have a ${dupRows[0].status} registration for this event.` };
      }

      const approvedCount = await getApprovedCount(eventId);
      if (approvedCount >= ev.max_participants) {
        return { success: false, statusCode: 400, message: 'Event has reached maximum participant capacity.' };
      }

      const matricNo = String(details.matric_no || '').trim() || null;
      const phoneNo = String(details.phone_number || '').trim() || null;
      const notes = String(details.participant_notes || '').trim() || null;

      const [result] = await pool.execute(
        `INSERT INTO Record (student_id, event_id, admin_id, matric_no, phone_number, participant_notes, status) VALUES (?, ?, NULL, ?, ?, ?, 'Pending')`,
        [studentId, eventId, matricNo, phoneNo, notes]
      );

      const [created] = await pool.execute(`SELECT * FROM Record WHERE record_id = ?`, [result.insertId]);
      return { success: true, record: created[0] };
    },

    async updatePendingRecord(recordId, studentId, newEventId, details = {}) {
      const [recRows] = await pool.execute(
        `SELECT * FROM Record WHERE record_id = ? AND student_id = ? LIMIT 1`,
        [recordId, studentId]
      );
      if (recRows.length === 0) {
        return { success: false, statusCode: 404, message: 'Registration record not found.' };
      }
      if (recRows[0].status !== 'Pending') {
        return { success: false, statusCode: 400, message: 'Only Pending registrations can be updated.' };
      }

      const [evRows] = await pool.execute(`SELECT * FROM Event WHERE event_id = ? LIMIT 1`, [newEventId]);
      if (evRows.length === 0) {
        return { success: false, statusCode: 404, message: 'Target event not found.' };
      }

      const [dupRows] = await pool.execute(
        `SELECT status FROM Record WHERE record_id <> ? AND student_id = ? AND event_id = ? AND status IN ('Pending', 'Approved') LIMIT 1`,
        [recordId, studentId, newEventId]
      );
      if (dupRows.length > 0) {
        return { success: false, statusCode: 409, message: `You already have a ${dupRows[0].status} registration for that event.` };
      }

      const approvedCount = await getApprovedCount(newEventId);
      if (approvedCount >= evRows[0].max_participants) {
        return { success: false, statusCode: 400, message: 'Target event has reached maximum participant capacity.' };
      }

      const matricNo = details.matric_no !== undefined ? (String(details.matric_no).trim() || null) : recRows[0].matric_no;
      const phoneNo = details.phone_number !== undefined ? (String(details.phone_number).trim() || null) : recRows[0].phone_number;
      const notes = details.participant_notes !== undefined ? (String(details.participant_notes).trim() || null) : recRows[0].participant_notes;

      await pool.execute(
        `UPDATE Record SET event_id = ?, matric_no = ?, phone_number = ?, participant_notes = ?, submission_date = CURRENT_TIMESTAMP WHERE record_id = ? AND student_id = ? AND status = 'Pending'`,
        [newEventId, matricNo, phoneNo, notes, recordId, studentId]
      );

      const [updated] = await pool.execute(`SELECT * FROM Record WHERE record_id = ?`, [recordId]);
      return { success: true, record: updated[0] };
    },

    async deletePendingRecord(recordId, studentId) {
      const [recRows] = await pool.execute(
        `SELECT status FROM Record WHERE record_id = ? AND student_id = ? LIMIT 1`,
        [recordId, studentId]
      );
      if (recRows.length === 0) {
        return { success: false, statusCode: 404, message: 'Registration record not found.' };
      }
      if (recRows[0].status !== 'Pending') {
        return { success: false, statusCode: 400, message: 'Only Pending registrations can be deleted.' };
      }

      await pool.execute(`DELETE FROM Record WHERE record_id = ? AND student_id = ? AND status = 'Pending'`, [
        recordId,
        studentId
      ]);
      return { success: true };
    },

    async getAllRecordsForAdmin(statusFilter) {
      const params = [];
      let whereClause = '';
      if (statusFilter && ['Pending', 'Approved', 'Rejected'].includes(statusFilter)) {
        whereClause = 'WHERE r.status = ?';
        params.push(statusFilter);
      }

      const [rows] = await pool.execute(
        `
        SELECT 
          r.record_id,
          r.student_id,
          r.event_id,
          r.admin_id,
          r.matric_no,
          r.phone_number,
          r.participant_notes,
          r.submission_date,
          r.status,
          s.full_name AS student_name,
          s.email AS student_email,
          s.faculty AS student_faculty,
          e.event_name,
          e.event_date,
          e.location,
          e.max_participants,
          a.full_name AS reviewed_by_name
        FROM Record r
        INNER JOIN Student s ON r.student_id = s.student_id
        INNER JOIN Event e ON r.event_id = e.event_id
        LEFT JOIN Administrator a ON r.admin_id = a.admin_id
        ${whereClause}
        ORDER BY r.submission_date DESC, r.record_id DESC
        `,
        params
      );
      return rows;
    },

    async reviewRecord(recordId, adminId, newStatus) {
      if (!['Approved', 'Rejected'].includes(newStatus)) {
        return { success: false, statusCode: 400, message: 'Status must be Approved or Rejected.' };
      }

      const [recRows] = await pool.execute(`SELECT * FROM Record WHERE record_id = ? LIMIT 1`, [recordId]);
      if (recRows.length === 0) {
        return { success: false, statusCode: 404, message: 'Registration record not found.' };
      }
      const rec = recRows[0];

      if (newStatus === 'Approved' && rec.status !== 'Approved') {
        const [evRows] = await pool.execute(`SELECT max_participants FROM Event WHERE event_id = ? LIMIT 1`, [rec.event_id]);
        if (evRows.length > 0) {
          const approvedCount = await getApprovedCount(rec.event_id);
          if (approvedCount >= evRows[0].max_participants) {
            return { success: false, statusCode: 400, message: 'Cannot approve: event has reached maximum capacity.' };
          }
        }
      }

      await pool.execute(`UPDATE Record SET status = ?, admin_id = ? WHERE record_id = ?`, [
        newStatus,
        adminId,
        recordId
      ]);

      const [updated] = await pool.execute(`SELECT * FROM Record WHERE record_id = ?`, [recordId]);
      return { success: true, record: updated[0] };
    }
  };
}

const db = DB_MODE === 'memory' ? createMemoryStore() : createMySqlStore();
module.exports = db;
