# EasyRead AI — Accessibility & Regional-Language Reader

A beginner-friendly full-stack capstone project. Users can paste article text or upload PDF/TXT documents, simplify content into three reading levels, create summaries and key takeaways, translate the key points into Odia or Hindi, listen with browser text-to-speech, and generate image alt text.

## Features

- Responsive HTML/CSS/JavaScript frontend
- Node.js + Express backend
- Google Gemini API integration (server-side only)
- PDF and TXT upload (8 MB limit)
- Beginner, Intermediate and Advanced reading levels
- Summary and key takeaways
- Odia and Hindi translation of the summary/key points
- Browser text-to-speech narration
- AI-generated image alt text (PNG, JPG, WEBP)
- JSON-file account storage for learning and local development
- Basic security headers, API rate limit, upload validation
- Uploaded content is processed in memory and not saved by this app

## Requirements

- Node.js 20.19 or newer (Node 22 or newer recommended)
- npm
- Internet connection
- Gemini API key from Google AI Studio

## Local setup

1. Extract the ZIP file.
2. Open the project folder in your code editor.
3. Open the terminal inside the project folder.
4. Install dependencies:

   ```bash
   npm install
   ```

5. Create your environment file:
   - Copy `.env.example` to `.env`.
   - Set `GEMINI_API_KEY` to your Google AI Studio key.

   ```env
   GEMINI_API_KEY=your_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   PORT=5000
   ```

6. Start the server:

   ```bash
   npm start
   ```

7. Open this address in your browser:

   `http://localhost:5000`

For development with automatic server restart, use `npm run dev`.

Local accounts are stored in the ignored `userdb.local.json` file. The legacy `userdb.json` file is not read or migrated.

## Deploy to Vercel

Vercel detects the exported Express app in `server.js`. Add `GEMINI_API_KEY` in **Project Settings → Environment Variables** for AI features. Vercel uses a temporary JSON file under `/tmp` for accounts.

This filesystem is temporary and isolated to serverless instances. Accounts can disappear after a cold start or redeploy, and signups on different instances may not see each other. This mode is for learning demos only; do not use real accounts or rely on it for persistent user data. Do not commit `.env` or paste secret values into chat. The `/api/health` route reports the AI-key status and account-storage mode.

## Get a Gemini API key

1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Sign in with your Google account.
3. Create an API key.
4. Copy it into `.env` locally, or into Vercel's `GEMINI_API_KEY` environment variable for a deployment.
5. Restart the server after editing `.env`.

API availability, model names, quotas and charges depend on Google's current account and region settings. If the configured model is unavailable to your key, change `GEMINI_MODEL` in `.env` to a model currently available in your AI Studio account.

## How to test

### Test 1 — Article simplification
Paste at least 20 characters of English text, select Beginner, and click **Make it easy to read**.

### Test 2 — Reading levels
Try the same article with Beginner, Intermediate and Advanced.

### Test 3 — Regional language
Choose Odia or Hindi and generate again. The summary and key takeaways are translated.

### Test 4 — PDF
Upload a text-based PDF. Scanned PDFs may not contain extractable text; OCR is not included in this starter version.

### Test 5 — Audio
Click Listen. The browser's built-in speech engine reads the simplified English text. Voice availability depends on the browser and operating system. Odia voice support may not be installed on every device.

### Test 6 — Alt text
Upload a PNG, JPG or WEBP image in the Image Accessibility section and click Generate alt text.

## API routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Server and API-key status |
| POST | `/api/auth/signup` | Create an account in the JSON file |
| POST | `/api/auth/login` | Verify an account from the JSON file |
| POST | `/api/analyze` | Article/PDF/TXT simplification, summary, takeaways and translation |
| POST | `/api/alt-text` | Image alt-text generation |

## Project structure

```text
easyread-ai/
├── public/
│   ├── auth.js
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── .env.example
├── .gitignore
├── package.json
├── server.js
├── userdb.local.json (generated locally, ignored by Git)
└── README.md
```

## Important limitations / future improvements

- Local accounts persist in `userdb.local.json`; Vercel account data is temporary and not shared across instances. Existing records in `userdb.json` are not migrated automatically.
- PDF extraction works for text-based PDFs. Scanned PDFs need OCR.
- Audio uses browser text-to-speech rather than generated MP3 files. Voice quality and language availability vary by device.
- AI output can contain mistakes. Check important legal, medical, academic or safety information against the original source.
- The server limits uploads to 8 MB and requests to 40 per 15 minutes per IP. For a public deployment, add stronger authentication, quotas, monitoring and privacy controls.
- Never commit `.env` or share your API key. If a key is exposed, revoke it in AI Studio and create a new one.

## Suggested 5-member team split

1. Member 1 — Frontend: page structure, forms and responsive design.
2. Member 2 — Frontend interactions: upload handling, results display and audio controls.
3. Member 3 — Backend: Express server, API routes and validation.
4. Member 4 — AI integration: Gemini prompts, simplification, translation and alt text.
5. Member 5 — Testing and documentation: test cases, demo, report and presentation.

## Suggested presentation line

"EasyRead AI is an accessibility-focused reading assistant. It transforms complex articles and documents into different reading levels, provides audio narration, creates image descriptions, and translates key information into Odia and Hindi. Our goal is to make digital information easier to understand and more inclusive."
