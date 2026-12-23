const express = require("express");
const path = require("path");
const os = require("os");
const fs = require("fs/promises");
const { promisify } = require("util");
const { randomBytes, scrypt, timingSafeEqual } = require("crypto");
const multer = require("multer");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const pdfParse = require("pdf-parse");
const { GoogleGenAI } = require("@google/genai");
const databaseConfig = require(path.resolve(__dirname, "..", "..", "database", "config"));

require("dotenv").config({
  path: path.resolve(__dirname, "..", "..", "env", ".env")
});

const app = express();
const scryptAsync = promisify(scrypt);

const PORT = process.env.PORT || 5000;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const MAX_TEXT_LENGTH = 30000;

const publicDir = path.resolve(__dirname, "..", "..", "frontend", "public");
const userDbFile = process.env.VERCEL
  ? path.join(os.tmpdir(), "codemasters-userdb.json")
  : databaseConfig.localUserDbFile;
let userDbQueue = Promise.resolve();

async function readUsers() {
  let contents;

  try {
    contents = await fs.readFile(userDbFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }

    throw error;
  }

  const users = JSON.parse(contents);
  if (!Array.isArray(users)) {
    throw new Error("The account JSON file must contain an array.");
  }

  return users;
}

async function writeUsers(users) {
  const temporaryFile = `${userDbFile}.${process.pid}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(users, null, 2), {
    encoding: "utf8",
    mode: 0o600
  });
  await fs.rename(temporaryFile, userDbFile);
}

function runUserStore(operation) {
  const result = userDbQueue.then(async () => operation(await readUsers()));
  userDbQueue = result.then(() => undefined, () => undefined);
  return result;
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

const speechLanguages = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "or-IN": "Odia",
  "sa-IN": "Sanskrit",
  "pa-IN": "Punjabi",
  "ur-IN": "Urdu",
  "ur-PK": "Urdu"
};

function hasGeminiApiKey() {
  const apiKey = typeof process.env.GEMINI_API_KEY === "string"
    ? process.env.GEMINI_API_KEY.trim()
    : "";
  return Boolean(
    apiKey &&
    !apiKey.includes("PASTE_") &&
    !["your_api_key", "your_api_key_here"].includes(apiKey.toLowerCase())
  );
}

function splitSpeechText(text, maxLength = 4000) {
  const chunks = [];
  let remaining = text;

  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf(" ", maxLength);
    if (splitAt < maxLength * 0.65) {
      splitAt = remaining.indexOf(" ", maxLength);
    }
    if (splitAt < 0) {
      splitAt = maxLength;
    }

    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

function createWav(pcm) {
  const header = Buffer.alloc(44);
  const sampleRate = 24000;
  const bytesPerSample = 2;

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * bytesPerSample, 28);
  header.writeUInt16LE(bytesPerSample, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

function getAI() {
  if (!hasGeminiApiKey()) {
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
    aiConfigured: hasGeminiApiKey(),
    accountStorage: process.env.VERCEL
      ? "temporary-json-file"
      : "local-json-file",
    supportedLanguages
  });
});

app.post("/api/speech", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object"
      ? req.body
      : {};
    const text = typeof body.text === "string"
      ? body.text.trim()
      : "";
    const languageCode = typeof body.language === "string"
      ? body.language
      : "";
    const languageName = Object.hasOwn(speechLanguages, languageCode)
      ? speechLanguages[languageCode]
      : "";

    if (!text || text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({
        error: `Enter text between 1 and ${MAX_TEXT_LENGTH.toLocaleString()} characters.`
      });
    }

    if (!languageName) {
      return res.status(400).json({
        error: "Choose a supported speech language."
      });
    }

    if (!hasGeminiApiKey()) {
      return res.status(503).json({
        error: "Multilingual speech is unavailable because the Gemini API key is not configured."
      });
    }

    const pcmChunks = [];
    for (const textChunk of splitSpeechText(text)) {
      let apiResponse;
      try {
        apiResponse = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": process.env.GEMINI_API_KEY
            },
            body: JSON.stringify({
              model: TTS_MODEL,
              input: [{
                type: "user_input",
                content: [{
                  type: "text",
                  text: textChunk,
                  annotations: [{
                    type: "speech_metadata",
                    style: `Read the exact text naturally in ${languageName} (${languageCode}) with clear native pronunciation. Do not translate it.`
                  }]
                }]
              }],
              response_format: {
                type: "audio",
                mime_type: "audio/l16",
                sample_rate: 24000
              },
              generation_config: {
                speech_config: [{
                  voice: "Kore"
                }]
              }
            }),
            signal: AbortSignal.timeout(60000)
          }
        );
      } catch (error) {
        if (error.name === "TimeoutError" || error.name === "AbortError") {
          error.status = 504;
          error.message = "The multilingual TTS request timed out. Please try again.";
        } else {
          error.status = 502;
          error.message = "Could not connect to the multilingual TTS service.";
        }
        throw error;
      }

      let result;
      try {
        result = await apiResponse.json();
      } catch {
        const error = new Error("The multilingual TTS service returned an invalid response.");
        error.status = 502;
        throw error;
      }

      if (!apiResponse.ok) {
        const details = result.error && result.error.message;
        const error = new Error(
          details
            ? `Gemini TTS request failed: ${details}`
            : `Gemini TTS request failed (${apiResponse.status}).`
        );
        error.status = 502;
        throw error;
      }

      const audioPart = (Array.isArray(result.steps) ? result.steps : [])
        .filter((step) => step.type === "model_output")
        .flatMap((step) => Array.isArray(step.content) ? step.content : [])
        .reverse()
        .find((part) => part.type === "audio" && typeof part.data === "string");

      if (!audioPart) {
        const error = new Error(
          `Gemini TTS returned no audio for ${languageName}. Try another voice or language.`
        );
        error.status = 502;
        throw error;
      }
      pcmChunks.push(Buffer.from(audioPart.data, "base64"));
    }

    const pcm = Buffer.concat(pcmChunks);
    if (!pcm.length) {
      const error = new Error(`Gemini TTS returned no audio for ${languageName}.`);
      error.status = 502;
      throw error;
    }

    res
      .set("Cache-Control", "no-store")
      .type("audio/wav")
      .send(createWav(pcm));
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      error.status = 504;
      error.message = "The multilingual TTS request timed out. Please try again.";
    }
    next(error);
  }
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

    const salt = randomBytes(16).toString("hex");
    const passwordHash = await scryptAsync(password, salt, 64);
    const created = await runUserStore(async (users) => {
      if (users.some((user) => user && user.email === email)) {
        return false;
      }

      users.push({
        email,
        name,
        salt,
        passwordHash: passwordHash.toString("hex"),
        createdAt: new Date()
      });

      await writeUsers(users);
      return true;
    });

    if (!created) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please log in."
      });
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

    if (!email || !password || password.length > 128) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password. Sign up first if you are new."
      });
    }

    const user = await runUserStore((users) =>
      users.find((record) => record && record.email === email)
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Incorrect email or password. Sign up first if you are new."
      });
    }

    if (
      typeof user.name !== "string" ||
      typeof user.salt !== "string" ||
      !/^[0-9a-f]{32}$/i.test(user.salt) ||
      typeof user.passwordHash !== "string" ||
      !/^[0-9a-f]{128}$/i.test(user.passwordHash)
    ) {
      throw new Error("The account JSON file contains an invalid user record.");
    }

    const submittedHash = await scryptAsync(password, user.salt, 64);
    const storedHash = Buffer.from(user.passwordHash, "hex");

    if (!timingSafeEqual(storedHash, submittedHash)) {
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
// START SERVER LOCALLY
// ========================================

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Vaniॐ is running at http://localhost:${PORT}`);
    console.log(`AI model: ${MODEL}`);
  });
}

module.exports = app;
