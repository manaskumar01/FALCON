import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import multer from "multer";
import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Tesseract from "tesseract.js";

dotenv.config();
const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, "..", "..");
const UPLOAD_DIR = path.join(__dirname, "uploads");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const redlightOutputRoot = path.join(
  WORKSPACE_ROOT,
  "redlight_detect",
  "Detect-red-traffic-light-violations-using-opencv-and-yolov10-main",
  "output"
);
const helmetOutputRoot = path.join(WORKSPACE_ROOT, "Helmat_Volation", "violations");
const annotateViolationImageScriptPath = path.join(__dirname, "annotate_violation_image.py");

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});
const upload = multer({ storage });

app.use("/api/evidence/redlight", express.static(redlightOutputRoot));
app.use("/api/evidence/helmet", express.static(helmetOutputRoot));

app.use(
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    credentials: false,
  })
);
app.use(express.json());

function runPythonScript(scriptPath, args = []) {
  const pythonCommand = process.env.PYTHON_PATH || "python";

  return new Promise((resolve, reject) => {
    const proc = spawn(pythonCommand, [scriptPath, ...args], {
      cwd: path.dirname(scriptPath),
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    proc.stderr.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        return reject(new Error(`Python script failed: ${stderr || stdout}`));
      }

      const lines = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const jsonLine = [...lines].reverse().find((line) => line.startsWith("{") && line.endsWith("}"));

      if (!jsonLine) {
        return reject(new Error(`Could not parse Python output: ${stdout}`));
      }

      try {
        resolve(JSON.parse(jsonLine));
      } catch (parseError) {
        reject(new Error(`Invalid JSON from Python script: ${parseError.message}`));
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to start Python script: ${err.message}`));
    });
  });
}

function toPublicEvidenceUrls(filePaths, rootDir, baseRoute) {
  return (filePaths || []).map((filePath) => {
    const relativePath = path.relative(rootDir, filePath).split(path.sep).join("/");
    return `${baseRoute}/${encodeURI(relativePath)}`;
  });
}

function normalizeVehicleNumber(value) {
  return (value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function getFileHash(filePath) {
  const fileBuffer = await fs.promises.readFile(filePath);
  return hashBuffer(fileBuffer);
}

function extractPlateCandidatesFromText(text) {
  const normalizedText = normalizeVehicleNumber(text);
  if (!normalizedText) {
    return [];
  }

  // Common Indian vehicle number shape: LLDDLLDDDD (and close variants).
  const regex = /[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{3,4}/g;
  const matches = normalizedText.match(regex) || [];
  const uniqueMatches = [...new Set(matches.map((match) => normalizeVehicleNumber(match)))];

  return uniqueMatches.sort((a, b) => b.length - a.length);
}

async function detectVehiclePlateFromImage(imagePath) {
  try {
    const image = await fs.promises.readFile(imagePath);
    const { data } = await Tesseract.recognize(image, "eng", {
      logger: () => {},
      tessedit_pageseg_mode: "7",
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
    });

    const candidates = extractPlateCandidatesFromText(data?.text || "");
    return candidates[0] || "";
  } catch (error) {
    console.error(`OCR failed for ${imagePath}:`, error.message);
    return "";
  }
}

function findUserByDetectedPlate(registeredUsers, detectedPlate) {
  const normalizedDetected = normalizeVehicleNumber(detectedPlate);
  if (!normalizedDetected) {
    return null;
  }

  let bestMatch = null;
  let bestScore = 0;

  for (const user of registeredUsers) {
    const normalizedRegistered = user.normalizedVehicleNumber;
    if (!normalizedRegistered) {
      continue;
    }

    const isExact = normalizedDetected === normalizedRegistered;
    const isClose =
      normalizedDetected.includes(normalizedRegistered) ||
      normalizedRegistered.includes(normalizedDetected);

    if (!isExact && !isClose) {
      continue;
    }

    const score = isExact ? 1000 + normalizedRegistered.length : normalizedRegistered.length;
    if (score > bestScore) {
      bestScore = score;
      bestMatch = user;
    }
  }

  return bestMatch;
}

async function ensureColumnExists(connection, tableName, columnName, columnDefinition) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS columnCount
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );

  if ((rows[0]?.columnCount || 0) === 0) {
    await connection.query(`ALTER TABLE ${tableName} ADD COLUMN ${columnDefinition}`);
  }
}

async function ensureUniqueIndexExists(connection, tableName, indexName, indexDefinition) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS indexCount
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND INDEX_NAME = ?`,
    [tableName, indexName]
  );

  if ((rows[0]?.indexCount || 0) === 0) {
    await connection.query(`ALTER TABLE ${tableName} ADD UNIQUE INDEX ${indexName} (${indexDefinition})`);
  }
}

// simple request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`, req.body || {});
  next();
});

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "1234",
  database: process.env.DB_NAME || "falcon",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// quick connection test for clearer startup errors
try {
  const conn = await pool.getConnection();
  await ensureColumnExists(conn, "users", "vehicle_number", "vehicle_number VARCHAR(32) NULL");
  await ensureColumnExists(conn, "users", "violation_id", "violation_id INT NULL");
  await ensureUniqueIndexExists(conn, "users", "idx_users_violation_id", "violation_id");
  await conn.query(`
    CREATE TABLE IF NOT EXISTS user_violations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(255) NOT NULL,
      violation_type ENUM('redlight', 'helmet') NOT NULL,
      image_url TEXT NOT NULL,
      image_hash CHAR(64) NOT NULL,
      detected_plate VARCHAR(32) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_user_created (username, created_at)
    )
  `);
  await ensureColumnExists(conn, "user_violations", "image_hash", "image_hash CHAR(64) NULL");
  await ensureColumnExists(
    conn,
    "user_violations",
    "detected_plate",
    "detected_plate VARCHAR(32) NULL"
  );
  await ensureUniqueIndexExists(conn, "user_violations", "idx_user_violations_image_hash", "image_hash");
  conn.release();
  console.log("MySQL connected");
} catch (err) {
  console.error("MySQL connection error:", err.message);
}

// health check
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body;
  try {
    const connection = await pool.getConnection();
    const [rows] = await connection.query(
      "SELECT username, role FROM users WHERE username = ? AND password = ?",
      [username, password]
    );
    connection.release();

    if (rows.length > 0) {
      res.json({ role: rows[0].role, username: rows[0].username });
    } else {
      res.status(401).json({ error: "Invalid Credentials" });
    }
  } catch (error) {
    console.error("Login handler error:", error);
    res.status(500).json({ error: "Server error. Check DB connection and table schema." });
  }
});

app.post("/api/register", async (req, res) => {
  const { username, password, violationId } = req.body;
  const parsedViolationId = Number.parseInt(violationId, 10);

  if (!username || !password || !violationId) {
    return res.status(400).json({ error: "Username, password and violation ID are required" });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  }

  if (!Number.isInteger(parsedViolationId) || parsedViolationId <= 0) {
    return res.status(400).json({ error: "Violation ID is invalid" });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // Check if username already exists
    const [existing] = await connection.query(
      "SELECT username FROM users WHERE username = ?",
      [username]
    );

    if (existing.length > 0) {
      await connection.rollback();
      return res.status(400).json({ error: "Username already exists" });
    }

    const [claimedViolation] = await connection.query(
      "SELECT id, username FROM user_violations WHERE id = ? LIMIT 1",
      [parsedViolationId]
    );

    if (claimedViolation.length === 0) {
      await connection.rollback();
      return res.status(400).json({ error: "Violation ID not found" });
    }

    const existingOwner = (claimedViolation[0].username || "").trim().toLowerCase();
    if (existingOwner && existingOwner !== "unassigned") {
      await connection.rollback();
      return res.status(400).json({ error: "Violation ID already linked to another user" });
    }

    // Insert new user with role 'user' and claimed violation id.
    await connection.query(
      "INSERT INTO users (username, password, role, vehicle_number, violation_id) VALUES (?, ?, 'user', NULL, ?)",
      [username, password, parsedViolationId]
    );

    await connection.query(
      "UPDATE user_violations SET username = ? WHERE id = ?",
      [username, parsedViolationId]
    );

    await connection.commit();

    res.json({ success: true, message: "Registration successful" });
  } catch (error) {
    if (connection) {
      await connection.rollback().catch(() => {});
    }
    console.error("Registration handler error:", error);
    res.status(500).json({ error: "Server error during registration" });
  } finally {
    if (connection) {
      connection.release();
    }
  }
});

app.get("/api/users", async (_req, res) => {
  try {
    const connection = await pool.getConnection();
    const [rows] = await connection.query(
      "SELECT username, violation_id AS violationId FROM users WHERE role = 'user' ORDER BY username ASC"
    );
    connection.release();

    res.json({ users: rows });
  } catch (error) {
    console.error("Users fetch error:", error);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

app.get("/api/violations/user/:username", async (req, res) => {
  const username = (req.params.username || "").trim();
  if (!username) {
    return res.status(400).json({ error: "Username is required" });
  }

  try {
    const connection = await pool.getConnection();
    const [rows] = await connection.query(
      `SELECT id, violation_type AS type, image_url AS imageUrl, detected_plate AS detectedPlate, created_at AS createdAt
       FROM user_violations
       WHERE username = ?
       ORDER BY created_at DESC`,
      [username]
    );
    connection.release();

    const redlight = rows.filter((item) => item.type === "redlight").map((item) => item.imageUrl);
    const helmet = rows.filter((item) => item.type === "helmet").map((item) => item.imageUrl);

    res.json({
      username,
      summary: {
        totalViolations: rows.length,
      },
      redlight: {
        count: redlight.length,
        evidence: redlight,
      },
      helmet: {
        count: helmet.length,
        evidence: helmet,
      },
      records: rows,
    });
  } catch (error) {
    console.error("User violations fetch error:", error);
    res.status(500).json({ error: "Failed to fetch user violations" });
  }
});

app.post("/api/violations/process", upload.single("video"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Video file is required" });
  }

  const uploadedVideoPath = req.file.path;
  const redlightScriptPath = path.join(
    WORKSPACE_ROOT,
    "redlight_detect",
    "Detect-red-traffic-light-violations-using-opencv-and-yolov10-main",
    "process_redlight.py"
  );
  const redlightModelPath = path.join(
    WORKSPACE_ROOT,
    "redlight_detect",
    "Detect-red-traffic-light-violations-using-opencv-and-yolov10-main",
    "yolov10s.pt"
  );
  const helmetScriptPath = path.join(WORKSPACE_ROOT, "Helmat_Volation", "process_helmet.py");
  const helmetModelPath = path.join(WORKSPACE_ROOT, "Helmat_Volation", "best.pt");

  try {
    const redlightResult = await runPythonScript(redlightScriptPath, [
      "--video",
      uploadedVideoPath,
      "--output",
      redlightOutputRoot,
      "--model",
      redlightModelPath,
    ]);

    const helmetResult = await runPythonScript(helmetScriptPath, [
      "--video",
      uploadedVideoPath,
      "--output",
      helmetOutputRoot,
      "--model",
      helmetModelPath,
    ]);

    const redlightEvidence = toPublicEvidenceUrls(
      redlightResult.images,
      redlightOutputRoot,
      "/api/evidence/redlight"
    );
    const helmetEvidence = toPublicEvidenceUrls(
      helmetResult.images,
      helmetOutputRoot,
      "/api/evidence/helmet"
    );

    const evidenceItems = [
      ...redlightEvidence.map((imageUrl, idx) => ({
        type: "redlight",
        imageUrl,
        absPath: redlightResult.images?.[idx],
      })),
      ...helmetEvidence.map((imageUrl, idx) => ({
        type: "helmet",
        imageUrl,
        absPath: helmetResult.images?.[idx],
      })),
    ];

    const connection = await pool.getConnection();

    const unassignedEvidence = [];
    const createdRecords = [];

    for (const evidence of evidenceItems) {
      if (!evidence.absPath) {
        unassignedEvidence.push({
          type: evidence.type,
          imageUrl: evidence.imageUrl,
          detectedPlate: "",
          reason: "Missing image path",
        });
        continue;
      }

      const imageHash = await getFileHash(evidence.absPath);
      const detectedPlate = await detectVehiclePlateFromImage(evidence.absPath);

      const [insertResult] = await connection.query(
        "INSERT INTO user_violations (username, violation_type, image_url, image_hash, detected_plate) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)",
        ["unassigned", evidence.type, evidence.imageUrl, imageHash, detectedPlate || null]
      );

      const violationId = insertResult.insertId;
      createdRecords.push({ violationId, imagePath: evidence.absPath, imageUrl: evidence.imageUrl });
    }

    for (const record of createdRecords) {
      await runPythonScript(annotateViolationImageScriptPath, [
        "--image",
        record.imagePath,
        "--id",
        String(record.violationId),
      ]);
    }
    connection.release();

    res.json({
      success: true,
      summary: {
        totalViolations: (redlightResult.violation_count || 0) + (helmetResult.violation_count || 0),
        autoAssignedCount: createdRecords.length,
        unassignedCount: unassignedEvidence.length,
      },
      redlight: {
        count: redlightResult.violation_count || 0,
        evidence: redlightEvidence,
      },
      helmet: {
        count: helmetResult.violation_count || 0,
        evidence: helmetEvidence,
      },
      unassignedEvidence,
    });
  } catch (error) {
    console.error("Video processing error:", error);
    res.status(500).json({ error: "Failed to process violations", details: error.message });
  } finally {
    fs.promises.unlink(uploadedVideoPath).catch(() => {});
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
