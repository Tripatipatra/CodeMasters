# EasyRead AI — Accessibility & Regional-Language Reader

A beginner-friendly full-stack capstone project. Users can paste article text or upload PDF/TXT documents, simplify content into three reading levels, create summaries and key takeaways, translate the key points into regional languages, listen with language-matched browser voices or Gemini TTS, and generate image alt text.

## Features

- Responsive HTML/CSS/JavaScript frontend
- Node.js + Express backend
- Google Gemini API integration (server-side only)
- PDF and TXT upload (8 MB limit), including Gemini OCR for scanned PDFs
- Beginner, Intermediate and Advanced reading levels
- Summary and key takeaways
- Automatic source-language detection and original-language simplification for English, Hindi, Odia, Sanskrit, Punjabi and Urdu
- Hindi, Odia, Sanskrit, Punjabi and Urdu translation of the summary/key points
- Multilingual text-to-speech with matching browser voices and Gemini TTS fallback
- AI-generated image alt text (PNG, JPG, WEBP)
- JSON-file account storage for learning and local development
- MongoDB-backed, per-account analysis history with reopen and delete controls
- Adjustable, locally saved accessibility preferences and visible keyboard focus
- TXT download and structured print-to-PDF export for analysis results
- Basic security headers, API rate limit, upload validation
- Uploaded content is processed in memory and not saved by this app

## Requirements

- Node.js 20.19 or newer (Node 22 or newer recommended)
- npm
- MongoDB local service or an Atlas connection URI (for saved analysis history)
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
   - Copy `env/.env.example` to `env/.env`.
   - Set `GEMINI_API_KEY` to your Google AI Studio key.
   - Set `MONGODB_URI` to your local MongoDB or Atlas connection URI.
   - Set `AUTH_SESSION_SECRET` to a random secret of at least 32 characters. Keep it private and stable between restarts.

   ```env
   GEMINI_API_KEY=your_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   GEMINI_TTS_MODEL=gemini-3.8-flash-tts
   MONGODB_URI=mongodb://127.0.0.1:27017/vani_reader
   AUTH_SESSION_SECRET=replace_with_a_random_secret_at_least_32_characters
   PORT=5000
   ```

   Analysis history is only available when MongoDB is configured and reachable. On local development, start your MongoDB service before using history. Production deployments must configure both `MONGODB_URI` and a stable `AUTH_SESSION_SECRET`.

6. Start the server:

   ```bash
   npm start
   ```

7. Open this address in your browser:

   `http://localhost:5000`

For development with automatic server restart, use `npm run dev`.

To start both the frontend and backend separately on this machine, use:

```bash
npm run start:separate
```

This runs the backend on port `5000` and the frontend on port `3000`, with frontend API requests proxied to the backend.

You can also run them independently:

```bash
npm run backend
npm run frontend
```

Local accounts are stored in the ignored `database/data/userdb.local.json` file. The legacy `database/data/userdb.json` file is not read or migrated. When signed in, article text and generated results are saved in MongoDB under that account's email. Use the dashboard history controls to reopen or permanently delete individual analyses.

## Deploy to Vercel

Vercel detects the exported Express app in `backend/src/server.js`. Add `GEMINI_API_KEY`, `MONGODB_URI` and a stable `AUTH_SESSION_SECRET` in **Project Settings → Environment Variables**.

Accounts use a temporary JSON file isolated to serverless instances and can disappear after a cold start or redeploy; signups on different instances may not see each other. Analysis history is stored in the configured MongoDB database. This mode is for learning demos only; do not use real accounts or rely on the JSON account store for persistent user data. Do not commit `.env` or paste secret values into chat. The `/api/health` route reports the AI-key status and account/history storage modes.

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
Paste content in one of the supported languages and verify the simplified text stays in that language. Choose Odia or Hindi to check the existing translation feature.

### Test 4 — PDF
Upload both a text-based PDF and a scanned PDF. Text is extracted directly when possible; otherwise Gemini transcribes the scanned pages before analysis.

### Test 5 — Audio
Click Listen for the simplified English text, or choose a regional language, analyze again, and click Play Translation. The app uses a matching installed browser voice when available and Gemini TTS when it is not. Gemini TTS requires a working `GEMINI_API_KEY`; model access, language quality, quotas and charges depend on your Google AI Studio account.

### Test 6 — Alt text
Upload a PNG, JPG or WEBP image in the Image Accessibility section and click Generate alt text.

### Test 7 — Accessibility and exports
Change text size or spacing, reload the page, and confirm preferences remain applied. Run an analysis, download TXT, and use **Print / Save PDF** to create a structured PDF.

## API routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Server and API-key status |
| POST | `/api/auth/signup` | Create an account in the JSON file |
| POST | `/api/auth/login` | Verify an account from the JSON file |
| GET | `/api/auth/me` | Get the signed-in account |
| POST | `/api/auth/logout` | Clear the signed-in session |
| POST | `/api/analyze` | Article/PDF/TXT simplification, OCR, language detection, summary, takeaways and translation |
| GET | `/api/history` | List the signed-in user's latest 50 saved analyses |
| GET | `/api/history/:id` | Reopen a saved analysis owned by the signed-in user |
| DELETE | `/api/history/:id` | Delete a saved analysis owned by the signed-in user |
| POST | `/api/speech` | Generate multilingual TTS audio when a matching browser voice is unavailable |
| POST | `/api/alt-text` | Image alt-text generation |

## Project structure

```text
easyread-ai/
├── frontend/
│   ├── public/
│   │   ├── auth.js
│   │   ├── app.js
│   │   ├── index.html
│   │   ├── login.html
│   │   └── styles.css
│   └── server.js
├── backend/
│   └── src/
│       ├── server.js
│       └── session-auth.js
├── database/
│   ├── models/
│   │   └── analysis-history.js
│   ├── config.js
│   └── data/
│       ├── userdb.local.json
│       └── userdb.json
├── env/
│   ├── .env
│   └── .env.example
├── scripts/
│   └── start-separate.js
├── test/
├── .gitignore
├── package.json
└── README.md
```

## Important limitations / future improvements

- Local accounts persist in `database/data/userdb.local.json`; Vercel account data is temporary and not shared across instances. Existing records in `database/data/userdb.json` are not migrated automatically.
- Scanned-PDF OCR and AI analysis require a working `GEMINI_API_KEY`; PDF pages are sent to Gemini when direct text extraction finds no readable content, which can incur usage charges.
- Print-to-PDF uses the browser's print dialog and semantic headings/lists; PDF tagging and screen-reader support depend on the browser's PDF generator.
- Browser voice availability varies by device. When no matching voice exists, the server sends the text to Gemini TTS using the configured Gemini API key; this requires network access and may incur usage charges. Gemini's published TTS language list does not currently list Urdu or Sanskrit, so those languages require a matching local browser voice or a provider/model that supports them. The app reports an error instead of substituting an English voice.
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
