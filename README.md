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
- MongoDB-backed account storage
- Basic security headers, API rate limit, upload validation
- Uploaded content is processed in memory and not saved by this app

## Requirements

- Node.js 20.19 or newer (Node 22 or newer recommended)
- npm
- Internet connection
- Gemini API key from Google AI Studio
- MongoDB Atlas database and connection string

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
   - Set `MONGODB_URI` to your MongoDB Atlas connection string.

   ```env
   GEMINI_API_KEY=your_api_key
   GEMINI_MODEL=gemini-3.5-flash-lite
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-host>/easyread_ai?retryWrites=true&w=majority
   MONGODB_DB=easyread_ai
   PORT=5000
   ```

6. Start the server:

   ```bash
   npm start
   ```

7. Open this address in your browser:

   `http://localhost:5000`

For development with automatic server restart, use `npm run dev`.

The first successful account request creates a unique index on the normalized email field. Accounts are stored in MongoDB; the previous local `userdb.json` file is no longer used and its contents are not migrated automatically.

## Deploy to Vercel

Vercel detects the exported Express app in `server.js`. Connect this GitHub repository in the Vercel dashboard and use `master` after merging these deployment changes. Before deploying, add these environment variables in **Project Settings → Environment Variables**:

- `GEMINI_API_KEY` — your rotated Google AI Studio key
- `MONGODB_URI` — your MongoDB Atlas connection string
- `MONGODB_DB` — optional; defaults to `easyread_ai`
- `GEMINI_MODEL` — optional; defaults to `gemini-3.5-flash-lite`

Add the variables to Production and Preview as appropriate, then deploy. Do not commit `.env` or paste secret values into chat. The `/api/health` route reports whether the Gemini key and database URI are configured.

## Get a Gemini API key

1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Sign in with your Google account.
3. Create an API key.
4. Copy it into `.env` as `GEMINI_API_KEY`.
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
| POST | `/api/auth/signup` | Create an account in MongoDB |
| POST | `/api/auth/login` | Verify an account in MongoDB |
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
└── README.md
```

## Important limitations / future improvements

- Accounts are stored in MongoDB Atlas. Existing records in the old local `userdb.json` file are not migrated automatically.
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
