const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || "fallback_matrix_hash_key_9921";

// -------------------------------------------------------------
// Database Fallback Engine (db.json)
// -------------------------------------------------------------
const DB_FILE = path.join(__dirname, 'db.json');

// Initialize local DB structure if it doesn't exist
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({
    users: [],
    tasks: [],
    solutions: [],
    system_history: []
  }, null, 2));
}

function getLocalDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    return { users: [], tasks: [], solutions: [], system_history: [] };
  }
}

function saveLocalDB(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("Failed to write to local DB:", e);
  }
}

// -------------------------------------------------------------
// PostgreSQL Connection Setup
// -------------------------------------------------------------
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgresql://antigravity_db_gel5_user:nOkp6nvZx6vdIvSqIG5GFOg0cXj9p7uy@dpg-d8rd396rnols73f9fft0-a.singapore-postgres.render.com/antigravity_db_gel5",
  ssl: { 
    rejectUnauthorized: false
  }
});

let useLocalDB = false;

// Attempt to wake up/check PostgreSQL
pool.query('SELECT NOW()')
  .then(() => {
    console.log("Database connected successfully. Using PostgreSQL.");
    useLocalDB = false;
  })
  .catch((err) => {
    console.warn("PostgreSQL connection failed. Falling back to local JSON database (db.json). Reason:", err.message);
    useLocalDB = true;
  });

// -------------------------------------------------------------
// REST API ROUTING
// -------------------------------------------------------------

// Database Initialization Table Script Setup Route
app.get('/api/setup', async (req, res) => {
  if (useLocalDB) {
    return res.json({ message: "Local JSON database is active and ready." });
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(50) UNIQUE NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password TEXT NOT NULL,
        token_balance INT DEFAULT 500,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE TABLE IF NOT EXISTS tasks (
        id VARCHAR(50) PRIMARY KEY,
        creator_id INT REFERENCES users(id),
        title TEXT NOT NULL,
        tool VARCHAR(50) NOT NULL,
        mass INT NOT NULL,
        bounty INT NOT NULL,
        screenshot_url TEXT,
        status VARCHAR(20) DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      
      CREATE TABLE IF NOT EXISTS solutions (
        id SERIAL PRIMARY KEY,
        task_id VARCHAR(50) NOT NULL,
        task_title TEXT NOT NULL,
        creator_id INT NOT NULL,
        solver_id INT REFERENCES users(id),
        solver_username VARCHAR(50) NOT NULL,
        proof_link TEXT NOT NULL,
        explanation TEXT NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS system_history (
        id SERIAL PRIMARY KEY,
        user_id INT REFERENCES users(id),
        action_type VARCHAR(50) NOT NULL,
        description TEXT NOT NULL,
        bounty_snapshot INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    res.json({ message: "Database table schemas initialized successfully." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User Registration Database Endpoint Route
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password } = req.body;

  if (useLocalDB) {
    const db = getLocalDB();
    const exists = db.users.find(u => u.username === username || u.email === email);
    if (exists) {
      return res.status(400).json({ message: "Node validation error: Email or Username already allocated." });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = {
      id: db.users.length + 1,
      username,
      email,
      password: hashedPassword,
      token_balance: 500,
      created_at: new Date().toISOString()
    };
    db.users.push(newUser);
    saveLocalDB(db);

    const token = jwt.sign({ id: newUser.id }, JWT_SECRET, { expiresIn: '7d' });
    const userResponse = { id: newUser.id, username: newUser.username, email: newUser.email, token_balance: newUser.token_balance };
    return res.status(201).json({ token, user: userResponse });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await pool.query(
      "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email, token_balance",
      [username, email, hashedPassword]
    );
    
    const user = result.rows[0];
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(400).json({ message: "Node validation error: Email or Username already allocated." });
  }
});

// User Authentication Verification Login Route
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  if (useLocalDB) {
    const db = getLocalDB();
    const user = db.users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ message: "Access Denied: Node mapping not found." });
    }
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Access Denied: Crypto Signature signature error." });
    }
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({
      token,
      user: { id: user.id, username: user.username, email: user.email, token_balance: user.token_balance }
    });
  }

  try {
    const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Access Denied: Node mapping not found." });
    }
    
    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Access Denied: Crypto Signature signature error." });
    }

    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: { id: user.id, username: user.username, email: user.email, token_balance: user.token_balance }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all active tasks
app.get('/api/tasks', async (req, res) => {
  if (useLocalDB) {
    const db = getLocalDB();
    const activeTasks = db.tasks.filter(t => t.status === 'active');
    return res.json(activeTasks);
  }

  try {
    const result = await pool.query(
      "SELECT * FROM tasks WHERE status = 'active' ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Deploy a new task
app.post('/api/tasks', async (req, res) => {
  const { id, creator_id, title, tool, mass, bounty, screenshot_url } = req.body;

  if (useLocalDB) {
    const db = getLocalDB();
    const userIndex = db.users.findIndex(u => u.id === parseInt(creator_id));
    if (userIndex === -1) {
      return res.status(400).json({ error: "User node not found." });
    }
    const user = db.users[userIndex];
    if (user.token_balance < bounty) {
      return res.status(400).json({ error: "Insufficient credits to stake bounty." });
    }

    // Deduct credits
    user.token_balance -= bounty;
    
    const newTask = {
      id,
      creator_id: parseInt(creator_id),
      title,
      tool,
      mass,
      bounty,
      screenshot_url,
      status: 'active',
      created_at: new Date().toISOString()
    };
    db.tasks.push(newTask);

    // Log history
    db.system_history.push({
      id: db.system_history.length + 1,
      user_id: user.id,
      action_type: 'DEPLOY_MASS',
      description: `Deployed roadblock: ${title.substring(0, 25)}...`,
      bounty_snapshot: user.token_balance,
      created_at: new Date().toISOString()
    });

    saveLocalDB(db);
    return res.status(201).json({ task: newTask, newBalance: user.token_balance });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check balance
    const userRes = await client.query("SELECT token_balance FROM users WHERE id = $1", [creator_id]);
    if (userRes.rows.length === 0) {
      throw new Error("User node not found.");
    }
    const balance = userRes.rows[0].token_balance;
    if (balance < bounty) {
      throw new Error("Insufficient credits to stake bounty.");
    }

    // Deduct balance
    const updateRes = await client.query(
      "UPDATE users SET token_balance = token_balance - $1 WHERE id = $2 RETURNING token_balance",
      [bounty, creator_id]
    );
    const newBalance = updateRes.rows[0].token_balance;

    // Insert task
    const taskRes = await client.query(
      `INSERT INTO tasks (id, creator_id, title, tool, mass, bounty, screenshot_url, status) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'active') RETURNING *`,
      [id, creator_id, title, tool, mass, bounty, screenshot_url]
    );

    // Log system action
    await client.query(
      `INSERT INTO system_history (user_id, action_type, description, bounty_snapshot) 
       VALUES ($1, 'DEPLOY_MASS', $2, $3)`,
      [creator_id, `Deployed roadblock: ${title.substring(0, 25)}...`, newBalance]
    );

    await client.query('COMMIT');
    res.status(201).json({ task: taskRes.rows[0], newBalance });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Submit Solution Endpoint (POST /api/solutions/submit)
app.post('/api/solutions/submit', async (req, res) => {
  const { task_id, task_title, creator_id, solver_id, solver_username, proof_link, explanation } = req.body;

  if (useLocalDB) {
    const db = getLocalDB();
    const newSolution = {
      id: db.solutions.length + 1,
      task_id,
      task_title,
      creator_id: parseInt(creator_id),
      solver_id: parseInt(solver_id),
      solver_username,
      proof_link,
      explanation,
      status: 'pending',
      created_at: new Date().toISOString()
    };
    db.solutions.push(newSolution);

    // Get current balance
    const user = db.users.find(u => u.id === parseInt(solver_id));
    const balance = user ? user.token_balance : 0;

    // Log history
    db.system_history.push({
      id: db.system_history.length + 1,
      user_id: parseInt(solver_id),
      action_type: 'INJECT_LIFT',
      description: `Submitted patch for roadblock task ${task_id}`,
      bounty_snapshot: balance,
      created_at: new Date().toISOString()
    });

    saveLocalDB(db);
    return res.status(201).json(newSolution);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const result = await client.query(
      `INSERT INTO solutions (task_id, task_title, creator_id, solver_id, solver_username, proof_link, explanation) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [task_id, task_title, creator_id, solver_id, solver_username, proof_link, explanation]
    );

    // Get current solver balance to snapshot
    const userRes = await client.query("SELECT token_balance FROM users WHERE id = $1", [solver_id]);
    const balance = userRes.rows.length > 0 ? userRes.rows[0].token_balance : 0;

    // Log history
    await client.query(
      `INSERT INTO system_history (user_id, action_type, description, bounty_snapshot) 
       VALUES ($1, 'INJECT_LIFT', $2, $3)`,
      [solver_id, `Submitted patch for roadblock task ${task_id}`, balance]
    );

    await client.query('COMMIT');
    res.status(201).json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Fetch Pending Solutions Endpoint (GET /api/solutions/pending/:userId)
app.get('/api/solutions/pending/:userId', async (req, res) => {
  const { userId } = req.params;

  if (useLocalDB) {
    const db = getLocalDB();
    const pending = db.solutions
      .filter(s => s.creator_id === parseInt(userId) && s.status === 'pending')
      .map(s => {
        const task = db.tasks.find(t => t.id === s.task_id);
        return { ...s, bounty: task ? task.bounty : 0 };
      });
    return res.json(pending);
  }

  try {
    const result = await pool.query(
      `SELECT s.*, t.bounty 
       FROM solutions s 
       LEFT JOIN tasks t ON s.task_id = t.id 
       WHERE s.creator_id = $1 AND s.status = 'pending' 
       ORDER BY s.created_at DESC`,
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Global Leaderboard Endpoint (GET /api/leaderboard)
app.get('/api/leaderboard', async (req, res) => {
  if (useLocalDB) {
    const db = getLocalDB();
    const board = db.users
      .map(u => ({ id: u.id, username: u.username, token_balance: u.token_balance }))
      .sort((a, b) => b.token_balance - a.token_balance)
      .slice(0, 50);
    return res.json(board);
  }

  try {
    const result = await pool.query(
      "SELECT id, username, token_balance FROM users ORDER BY token_balance DESC LIMIT 50"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch User History (GET /api/history/:userId)
app.get('/api/history/:userId', async (req, res) => {
  const { userId } = req.params;

  if (useLocalDB) {
    const db = getLocalDB();
    const history = db.system_history
      .filter(h => h.user_id === parseInt(userId))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 50);
    return res.json(history);
  }

  try {
    const result = await pool.query(
      "SELECT * FROM system_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
      [userId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Log System Action (POST /api/history)
app.post('/api/history', async (req, res) => {
  const { user_id, action_type, description, bounty_snapshot } = req.body;

  if (useLocalDB) {
    const db = getLocalDB();
    const newLog = {
      id: db.system_history.length + 1,
      user_id: parseInt(user_id),
      action_type,
      description,
      bounty_snapshot: bounty_snapshot || 0,
      created_at: new Date().toISOString()
    };
    db.system_history.push(newLog);
    saveLocalDB(db);
    return res.status(201).json(newLog);
  }

  try {
    const result = await pool.query(
      "INSERT INTO system_history (user_id, action_type, description, bounty_snapshot) VALUES ($1, $2, $3, $4) RETURNING *",
      [user_id, action_type, description, bounty_snapshot || 0]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Verify & Disburse Bounty Transaction Endpoint (POST /api/solutions/verify)
app.post('/api/solutions/verify', async (req, res) => {
  const { solution_id, task_id, creator_id, solver_id, bounty_amount } = req.body;
  
  if (useLocalDB) {
    const db = getLocalDB();
    const solIndex = db.solutions.findIndex(s => s.id === parseInt(solution_id));
    const taskIndex = db.tasks.findIndex(t => t.id === task_id);
    const solverIndex = db.users.findIndex(u => u.id === parseInt(solver_id));

    if (solIndex !== -1) db.solutions[solIndex].status = 'accepted';
    if (taskIndex !== -1) db.tasks[taskIndex].status = 'zero-g';
    if (solverIndex !== -1) {
      db.users[solverIndex].token_balance += bounty_amount;
      
      // Log for solver
      db.system_history.push({
        id: db.system_history.length + 1,
        user_id: parseInt(solver_id),
        action_type: 'BOUNTY_EARNED',
        description: `Verified fix for Task ${task_id}`,
        bounty_snapshot: db.users[solverIndex].token_balance,
        created_at: new Date().toISOString()
      });
    }

    // Log for creator
    const creator = db.users.find(u => u.id === parseInt(creator_id));
    const creatorBal = creator ? creator.token_balance : 0;
    db.system_history.push({
      id: db.system_history.length + 1,
      user_id: parseInt(creator_id),
      action_type: 'BOUNTY_PAID',
      description: `Bounty paid to solver for Task ${task_id}`,
      bounty_snapshot: creatorBal,
      created_at: new Date().toISOString()
    });

    saveLocalDB(db);
    return res.json({ message: "Solution verified and tokens transferred successfully." });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Step A: Update solution status
    await client.query(
      "UPDATE solutions SET status = 'accepted' WHERE id = $1",
      [solution_id]
    );

    // Step B: Update task status to zero-g
    await client.query(
      "UPDATE tasks SET status = 'zero-g' WHERE id = $1",
      [task_id]
    );
    
    // Step C: Increment solver bounty balance
    const updateRes = await client.query(
      "UPDATE users SET token_balance = token_balance + $1 WHERE id = $2 RETURNING token_balance",
      [bounty_amount, solver_id]
    );
    const newSolverBalance = updateRes.rows[0].token_balance;
    
    // Step D: Log telemetry securely into history for solver
    await client.query(
      "INSERT INTO system_history (user_id, action_type, description, bounty_snapshot) VALUES ($1, $2, $3, $4)",
      [solver_id, 'BOUNTY_EARNED', `Verified fix for Task ${task_id}`, newSolverBalance]
    );

    // Step E: Log history for creator (bounty paid)
    const creatorRes = await client.query("SELECT token_balance FROM users WHERE id = $1", [creator_id]);
    const creatorBalance = creatorRes.rows.length > 0 ? creatorRes.rows[0].token_balance : 0;
    await client.query(
      "INSERT INTO system_history (user_id, action_type, description, bounty_snapshot) VALUES ($1, 'BOUNTY_PAID', $2, $3)",
      [creator_id, `Bounty paid to solver for Task ${task_id}`, creatorBalance]
    );
    
    await client.query('COMMIT');
    res.json({ message: "Solution verified and tokens transferred successfully." });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: "Transaction failed. Tokens rolled back. " + err.message });
  } finally {
    client.release();
  }
});

// -------------------------------------------------------------
// CLOUDINARY UPLOAD ENDPOINT
// -------------------------------------------------------------
cloudinary.config({
  cloud_name: 'dbidykk4a',
  api_key: '982826199143664',
  api_secret: '55qapRJG7SKnRYp2-nVZw28ibaA',
  secure: true
});

const upload = multer({ storage: multer.memoryStorage() });

app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }

  const uploadStream = cloudinary.uploader.upload_stream(
    { folder: 'antigravity_proofs', resource_type: 'auto' },
    (error, result) => {
      if (error) {
        console.error('Cloudinary upload error:', error);
        return res.status(500).json({ error: 'Failed to upload to Cloudinary' });
      }
      res.json({ secure_url: result.secure_url });
    }
  );
  uploadStream.end(req.file.buffer);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server executing safely on slot node portfolio port: ${PORT}`));
