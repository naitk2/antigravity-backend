const { Pool } = require('pg');
const pool = new Pool({
  connectionString: "postgresql://antigravity_db_gel5_user:nOkp6nvZx6vdIvSqIG5GFOg0cXj9p7uy@dpg-d8rd396rnols73f9fft0-a.singapore-postgres.render.com/antigravity_db_gel5",
  ssl: { rejectUnauthorized: false }
});

async function run() {
  try {
    const result = await pool.query('SELECT id, username, email, token_balance, created_at FROM users');
    console.log("--- USERS TABLE RECORDS ---");
    if (result.rows.length === 0) {
      console.log("The users table is currently empty.");
    } else {
      console.table(result.rows);
    }
  } catch (err) {
    console.error("Database query failed:", err.message);
  } finally {
    pool.end();
  }
}
run();
