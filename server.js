
require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs/promises");
const { promisify } = require("util");
const { randomBytes, scrypt, timingSafeEqual } = require("crypto");
const multer = require("multer");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const pdfParse = require("pdf-parse");
const { GoogleGenAI } = require("@google/genai");

const app = express();
const scryptAsync = promisify(scrypt);
const users = new Map();

const PORT = process.env.PORT || 5000;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const MAX_TEXT_LENGTH = 30000;

const publicDir = path.join(__dirname, "public");
const userDbPath = path.join(__dirname, "userdb.json");
let userDbWriteQueue = Promise.resolve();

async function loadUsers() {
  try {
    await fs.writeFile(userDbPath, "[]\n", {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600
    });
  } catch (error) {
    if (error.code !== "EEXIST") {
      throw error;
    }
  }

  const contents = await fs.readFile(userDbPath, "utf8");
  let records;

  try {
    records = JSON.parse(contents);
  } catch (error) {
    throw new Error(`userdb.json contains invalid JSON: ${error.message}`);
  }

  if (!Array.isArray(records)) {
    throw new Error("userdb.json must contain an array of user records.");
  }

  for (const record of records) {
    if (
      !record ||
      typeof record.email !== "string" ||
      typeof record.name !== "string" ||
      typeof record.salt !== "string" ||
      !/^[0-9a-f]{32}$/i.test(record.salt) ||
      typeof record.passwordHash !== "string" ||
      !/^[0-9a-f]{128}$/i.test(record.passwordHash)
    ) {
      throw new Error("userdb.json contains an invalid user record.");
    }

    const email = record.email.trim().toLowerCase();
    if (!email || users.has(email)) {
      throw new Error("userdb.json contains an empty or duplicate email.");
    }

    users.set(email, {
      name: record.name,
      salt: record.salt,
      passwordHash: Buffer.from(record.passwordHash, "hex")
    });
  }
}

function persistUsers() {
  const write = userDbWriteQueue.then(async () => {
    const records = Array.from(users, ([email, user]) => ({
      email,
      name: user.name,
      salt: user.salt,
      passwordHash: user.passwordHash.toString("hex")
    }));
    const temporaryPath = `${userDbPath}.tmp`;

    await fs.writeFile(
      temporaryPath,
      `${JSON.stringify(records, null, 2)}\n`,
      { encoding: "utf8", mode: 0o600 }
    );
    await fs.rename(temporaryPath, userDbPath);
  });

  userDbWriteQueue = write.catch(() => {});
  return write;
}

// ========================================
// MIDDLEWARE
// ========================================

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));

// Serve frontend files
app.use(express.static(publicDir, { index: false }));

// ========================================
// RATE LIMITING
// ========================================

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many requests. Please wait a few minutes."
  }
});

app.use("/api/", apiLimiter);

// ========================================
// AI HELPERS
// ========================================

const supportedLanguages = [
  "none",
  "English",
  "Hindi",
  "Odia",
  "Sanskrit",
  "Punjabi",
  "Urdu"
];

function getAI() {
  if (
    !process.env.GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY.includes("PASTE_")
  ) {
    const error = new Error("Gemini API key is missing.");
    error.status = 503;
    throw error;
  }

  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
  });
}

function cleanText(value) {
  return typeof value === "string"
    ? value.trim().slice(0, MAX_TEXT_LENGTH)
    : "";
}

function parseJsonFromModel(text) {
  const cleaned = text
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("The AI returned an unexpected response.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

// ========================================
// HEALTH CHECK
// ========================================

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    app: "Vaniॐ",
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    supportedLanguages
  });
});

// ========================================
// AUTHENTICATION
// ========================================

app.post("/api/auth/signup", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object"
      ? req.body
      : {};
    const name = typeof body.name === "string"
      ? body.name.trim()
      : "";
    const email = typeof body.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
    const password = typeof body.password === "string"
      ? body.password
      : "";

    if (!name || name.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Enter your name (up to 100 characters)."
      });
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid email address."
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters."
      });
    }

    if (users.has(email)) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please log in."
      });
    }

    const salt = randomBytes(16).toString("hex");
    const passwordHash = await scryptAsync(password, salt, 64);

    if (users.has(email)) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please log in."
      });
    }

    users.set(email, {
      name,
      salt,
      passwordHash
    });

    try {
      await persistUsers();
    } catch (error) {
      users.delete(email);
      throw error;
    }

    res.status(201).json({
      success: true,
      message: "Signup successful."
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object"
      ? req.body
      : {};
    const email = typeof body.email === "string"
      ? body.email.trim().toLowerCase()
      : "";
    const password = typeof body.password === "string"
      ? body.password
      : "";
    const user = users.get(email);

    if (!user || !password || password.length > 128) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password. Sign up first if you are new."
      });
    }

    const submittedHash = await scryptAsync(password, user.salt, 64);

    if (!timingSafeEqual(user.passwordHash, submittedHash)) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password. Sign up first if you are new."
      });
    }

    res.json({
      success: true,
      message: `Welcome back, ${user.name}.`
    });
  } catch (error) {
    next(error);
  }
});

// ========================================
// FILE UPLOAD CONFIGURATION
// ========================================

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: 8 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "application/pdf",
      "text/plain",
      "image/png",
      "image/jpeg",
      "image/webp"
    ];

    if (!allowed.includes(file.mimetype)) {
      return cb(
        new Error(
          "Unsupported file type. Use PDF, TXT, PNG, JPG or WEBP."
        )
      );
    }

    cb(null, true);
  }
});

// ========================================
// ARTICLE ANALYSIS
// ========================================

app.post(
  "/api/analyze",
  upload.single("document"),
  async (req, res, next) => {
    try {
      let articleText = cleanText(req.body.text);

      const readingLevel = [
        "beginner",
        "intermediate",
        "advanced"
      ].includes(req.body.readingLevel)
        ? req.body.readingLevel
        : "beginner";

      const language = supportedLanguages.includes(req.body.language)
        ? req.body.language
        : "none";

      // Read uploaded files
      if (req.file) {
        if (req.file.mimetype === "application/pdf") {
          const parsed = await pdfParse(req.file.buffer);
          articleText = cleanText(parsed.text);
        } else if (req.file.mimetype === "text/plain") {
          articleText = cleanText(
            req.file.buffer.toString("utf8")
          );
        } else {
          return res.status(400).json({
            error: "For reading, upload a PDF or TXT file."
          });
        }
      }

      if (!articleText || articleText.length < 20) {
        return res.status(400).json({
          error: "Please provide at least 20 characters of readable text."
        });
      }

      const translationInstruction = language === "none"
        ? "Write the summary and key takeaways in English."
        : `Translate the summary and key takeaways into ${language}.`;

      const prompt = `
You are Vaniॐ, an AI accessibility reading assistant.

Simplify the source accurately at the ${readingLevel} reading level.

Do not invent facts.
Preserve important names, dates and numbers.

Create:
- A short title
- Simplified text
- A 2-3 sentence summary
- 3-5 key takeaways

${translationInstruction}

Return valid JSON only:

{
  "title": "Short title",
  "simplifiedText": "Simplified content",
  "summary": "Short summary",
  "keyTakeaways": [
    "Point 1",
    "Point 2",
    "Point 3"
  ],
  "translation": "Translated summary and key takeaways"
}

SOURCE CONTENT:
${articleText}
`;

      const ai = getAI();

      const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          temperature: 0.3
        }
      });

      const result = parseJsonFromModel(response.text || "");

      if (!result.simplifiedText || !result.summary) {
        throw new Error("The AI response was incomplete.");
      }

      res.json({
        title: String(
          result.title || "Your Easy Read"
        ).slice(0, 180),

        simplifiedText: String(result.simplifiedText),

        summary: String(result.summary),

        keyTakeaways: Array.isArray(result.keyTakeaways)
          ? result.keyTakeaways.map(String).slice(0, 8)
          : [],

        translation: String(result.translation || "")
      });

    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// IMAGE ALT TEXT
// ========================================

app.post(
  "/api/alt-text",
  upload.single("image"),
  async (req, res, next) => {
    try {
      if (
        !req.file ||
        !req.file.mimetype.startsWith("image/")
      ) {
        return res.status(400).json({
          error: "Choose a PNG, JPG or WEBP image."
        });
      }

      const ai = getAI();
      const base64 = req.file.buffer.toString("base64");

      const response = await ai.models.generateContent({
        model: MODEL,
        contents: [
          {
            inlineData: {
              mimeType: req.file.mimetype,
              data: base64
            }
          },
          `Write concise accessibility alt text.
Describe important visible content neutrally.
Do not guess identities or invisible details.
Return only the alt-text sentence.`
        ],
        config: {
          temperature: 0.2
        }
      });

      res.json({
        altText: (response.text || "").trim()
      });

    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// MAIN ROUTES
// ========================================

app.get("/", (req, res) => {
  res.sendFile(
    path.join(publicDir, "login.html")
  );
});

app.get("/index.html", (req, res) => {
  res.sendFile(
    path.join(publicDir, "index.html")
  );
});

// ========================================
// UNKNOWN PAGE
// ========================================

app.use((req, res) => {
  res.status(404).send("Page not found.");
});

// ========================================
// ERROR HANDLING
// ========================================

app.use((err, req, res, next) => {
  console.error(err);

  if (
    err instanceof multer.MulterError &&
    err.code === "LIMIT_FILE_SIZE"
  ) {
    return res.status(400).json({
      error: "File is too large. Maximum size is 8 MB."
    });
  }

  const status = err.status || 500;

  res.status(status).json({
    error: status === 500
      ? "Something went wrong. Check the server terminal."
      : err.message
  });
});

// ========================================
// START SERVER
// ========================================

loadUsers()
  .then(() => {
    app.listen(PORT, () => {
      console.log(
        `Vaniॐ is running at http://localhost:${PORT}`
      );

      console.log(`AI model: ${MODEL}`);
      console.log(`User database: ${userDbPath}`);
    });
  })
  .catch((error) => {
    console.error("Could not load user database:", error);
    process.exitCode = 1;
  });
