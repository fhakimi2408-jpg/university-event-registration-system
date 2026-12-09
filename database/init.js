require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function initDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  try {
    console.log('Connected to MySQL server. Running database/schema.sql...');
    await connection.query(sql);
    console.log('Database "university_event_db" initialized and seeded successfully.');
  } finally {
    await connection.end();
  }
}

initDatabase().catch((err) => {
  const detail = err.message || err.code || (err.errors && err.errors.map((e) => e.message || e.code).join('; ')) || String(err);
  console.error('Failed to initialize MySQL database:', detail);
  if (err.code === 'ECONNREFUSED' || detail.includes('ECONNREFUSED')) {
    console.error('Hint: MySQL is not running on port 3306. Open Laragon and click "Start All", then run "npm run db:init" again.');
  }
  process.exit(1);
});
