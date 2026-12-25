const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.AUTH_SESSION_SECRET = "history-tests-session-secret-1234567890";
const testUserDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "vani-history-test-"));
process.env.VANI_USER_DB_FILE = path.join(testUserDirectory, "users.json");

const {
  createSessionToken,
  getSessionUser
} = require("../backend/src/session-auth");
const app = require("../backend/src/server");
const mongoHistoryStore = require("../database/models/analysis-history");
const fetch = globalThis.fetch;

const ownId = "64b000000000000000000001";
const otherId = "64b000000000000000000002";
const generatedId = "64b000000000000000000003";
const records = [
  {
    _id: ownId,
    userEmail: "reader@example.com",
    sourceText: "A source article that is long enough for a saved analysis.",
    readingLevel: "beginner",
    translationLanguage: "none",
    createdAt: new Date("2025-01-01T00:00:00.000Z"),
    title: "My saved article",
    result: {
      title: "My saved article",
      simplifiedText: "A clear version.",
      summary: "A short summary.",
      keyTakeaways: ["One point"],
      translation: "An English summary."
    }
  },
  {
    _id: otherId,
    userEmail: "another-reader@example.com",
    sourceText: "Another reader's saved source.",
    readingLevel: "intermediate",
    translationLanguage: "Hindi",
    createdAt: new Date("2025-01-02T00:00:00.000Z"),
    title: "Another reader's article",
    result: {
      title: "Another reader's article",
      simplifiedText: "Private text.",
      summary: "Private summary.",
      keyTakeaways: [],
      translation: "निजी सारांश।"
    }
  }
];

app.locals.analysisHistory = {
  async listForUser(email) {
    return records
      .filter((record) => record.userEmail === email)
      .map(({ _id, readingLevel, translationLanguage, createdAt, result }) => ({
        _id,
        result: { title: result.title },
        readingLevel,
        translationLanguage,
        createdAt
      }));
  },
  async createForUser(email, record) {
    records.push({
      _id: generatedId,
      userEmail: email,
      ...record,
      createdAt: new Date()
    });
    return { _id: generatedId };
  },
  async findForUser(id, email) {
    return records.find((record) =>
      record._id === id && record.userEmail === email
    ) || null;
  },
  async deleteForUser(id, email) {
    const index = records.findIndex((record) =>
      record._id === id && record.userEmail === email
    );
    if (index === -1) {
      return false;
    }
    records.splice(index, 1);
    return true;
  }
};

const readerToken = createSessionToken({
  email: "reader@example.com",
  name: "Reader"
});
const otherReaderToken = createSessionToken({
  email: "another-reader@example.com",
  name: "Another Reader"
});

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(testUserDirectory, { recursive: true, force: true });
});

function authHeaders(token) {
  return { Cookie: `vani_session=${token}` };
}

function tamperToken(token) {
  const replacement = token.endsWith("x") ? "y" : "x";
  return `${token.slice(0, -1)}${replacement}`;
}

test("history endpoints require a valid signed-in session", async () => {
  const response = await fetch(`${baseUrl}/api/history`);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), {
    error: "Please log in to access your analysis history."
  });

  const invalidToken = tamperToken(readerToken);
  const invalidResponse = await fetch(`${baseUrl}/api/history`, {
    headers: authHeaders(invalidToken)
  });
  assert.equal(invalidResponse.status, 401);
});

test("history reports an explicit service error when MongoDB is not configured", async () => {
  const previousStore = app.locals.analysisHistory;
  const previousUri = process.env.MONGODB_URI;
  const previousConsoleError = console.error;
  const loggedErrors = [];
  delete process.env.MONGODB_URI;
  app.locals.analysisHistory = mongoHistoryStore;
  console.error = (...args) => loggedErrors.push(args);

  try {
    const response = await fetch(`${baseUrl}/api/history`, {
      headers: authHeaders(readerToken)
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: "Analysis history is unavailable. Configure MONGODB_URI."
    });
    assert.equal(loggedErrors.length, 1);
    assert.match(String(loggedErrors[0][0]), /Analysis history is unavailable/);
  } finally {
    console.error = previousConsoleError;
    app.locals.analysisHistory = previousStore;
    if (previousUri === undefined) {
      delete process.env.MONGODB_URI;
    } else {
      process.env.MONGODB_URI = previousUri;
    }
  }
});

test("a signed-in user only lists and opens their own history", async () => {
  const listResponse = await fetch(`${baseUrl}/api/history`, {
    headers: authHeaders(readerToken)
  });
  assert.equal(listResponse.status, 200);
  const { items } = await listResponse.json();
  assert.equal(items.length, 1);
  assert.equal(items[0].id, ownId);
  assert.equal(items[0].title, "My saved article");
  assert.equal(Object.hasOwn(items[0], "sourceText"), false);

  const itemResponse = await fetch(`${baseUrl}/api/history/${ownId}`, {
    headers: authHeaders(readerToken)
  });
  assert.equal(itemResponse.status, 200);
  const item = await itemResponse.json();
  assert.equal(item.sourceText, records[0].sourceText);
  assert.equal(item.simplifiedText, "A clear version.");

  const otherItemResponse = await fetch(`${baseUrl}/api/history/${otherId}`, {
    headers: authHeaders(readerToken)
  });
  assert.equal(otherItemResponse.status, 404);

  const otherListResponse = await fetch(`${baseUrl}/api/history`, {
    headers: authHeaders(otherReaderToken)
  });
  assert.equal(otherListResponse.status, 200);
  const otherList = await otherListResponse.json();
  assert.equal(otherList.items[0].id, otherId);
});

test("analysis preserves translation behavior and saves results to the signed-in user", async () => {
  const previousGenerator = app.locals.generateAIContent;
  let analysisPrompt = "";
  app.locals.generateAIContent = async ({ contents }) => {
    analysisPrompt = contents;
    return {
      text: JSON.stringify({
        title: "A regional article",
        sourceLanguage: "Hindi",
        simplifiedText: "सरल हिंदी पाठ।",
        summary: "यह एक सारांश है।",
        keyTakeaways: ["मुख्य बात"],
        translation: "An English summary."
      })
    };
  };

  try {
    const form = new FormData();
    form.append("text", "This article contains enough source text to analyze.");
    form.append("readingLevel", "beginner");
    form.append("language", "none");
    const response = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      headers: authHeaders(readerToken),
      body: form
    });

    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.sourceLanguage, "Hindi");
    assert.equal(result.sourceText, "This article contains enough source text to analyze.");
    assert.equal(result.historySaved, true);
    assert.equal(result.historyId, generatedId);
    assert.match(analysisPrompt, /Simplify the source accurately/);
    assert.match(
      analysisPrompt,
      /write the simplified text, summary and key takeaways in that same language/
    );
    assert.match(analysisPrompt, /English translation of the summary/);

    const saved = records.find((record) => record._id === generatedId);
    assert.equal(saved.userEmail, "reader@example.com");
    assert.equal(saved.translationLanguage, "none");
    assert.equal(saved.sourceText, "This article contains enough source text to analyze.");
    assert.equal(saved.result.translation, "An English summary.");
  } finally {
    app.locals.generateAIContent = previousGenerator;
    const savedIndex = records.findIndex((record) => record._id === generatedId);
    if (savedIndex !== -1) {
      records.splice(savedIndex, 1);
    }
  }
});

test("scanned PDFs are transcribed before the existing analysis prompt runs", async () => {
  const previousParser = app.locals.parsePdf;
  const previousGenerator = app.locals.generateAIContent;
  const generatedContents = [];
  app.locals.parsePdf = async () => ({ text: "" });
  app.locals.generateAIContent = async ({ contents }) => {
    generatedContents.push(contents);
    if (Array.isArray(contents)) {
      return { text: "OCR extracted text from the scanned document." };
    }
    return {
      text: JSON.stringify({
        title: "Scanned article",
        sourceLanguage: "English",
        simplifiedText: "A simple text.",
        summary: "A short summary.",
        keyTakeaways: ["A takeaway"],
        translation: "A short English summary."
      })
    };
  };

  try {
    const form = new FormData();
    form.append("document", new Blob(["test-pdf"], { type: "application/pdf" }), "scan.pdf");
    form.append("readingLevel", "intermediate");
    form.append("language", "Hindi");
    const response = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      headers: authHeaders(readerToken),
      body: form
    });

    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.historySaved, true);
    assert.equal(generatedContents.length, 2);
    assert.equal(generatedContents[0][0].inlineData.mimeType, "application/pdf");
    assert.match(
      generatedContents[1],
      /Hindi translation of the summary and key takeaways/
    );
    const saved = records.find((record) => record._id === generatedId);
    assert.equal(saved.sourceText, "OCR extracted text from the scanned document.");
    assert.equal(saved.translationLanguage, "Hindi");
  } finally {
    app.locals.parsePdf = previousParser;
    app.locals.generateAIContent = previousGenerator;
    const savedIndex = records.findIndex((record) => record._id === generatedId);
    if (savedIndex !== -1) {
      records.splice(savedIndex, 1);
    }
  }
});

test("text-based PDFs use extracted text directly and remain usable without sign-in", async () => {
  const previousParser = app.locals.parsePdf;
  const previousGenerator = app.locals.generateAIContent;
  const generatedContents = [];
  const text = "Readable text already present in this normal PDF document.";
  app.locals.parsePdf = async () => ({ text });
  app.locals.generateAIContent = async ({ contents }) => {
    generatedContents.push(contents);
    return {
      text: JSON.stringify({
        title: "Text PDF",
        sourceLanguage: "English",
        simplifiedText: "A simple text.",
        summary: "A short summary.",
        keyTakeaways: ["A takeaway"],
        translation: "A short English summary."
      })
    };
  };

  try {
    const form = new FormData();
    form.append("document", new Blob(["test-pdf"], { type: "application/pdf" }), "article.pdf");
    form.append("readingLevel", "beginner");
    form.append("language", "none");
    const response = await fetch(`${baseUrl}/api/analyze`, {
      method: "POST",
      body: form
    });

    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.historySaved, false);
    assert.equal(result.sourceText, text);
    assert.equal(generatedContents.length, 1);
    assert.equal(typeof generatedContents[0], "string");
  } finally {
    app.locals.parsePdf = previousParser;
    app.locals.generateAIContent = previousGenerator;
  }
});

test("history deletion is owner-scoped and validates record IDs", async () => {
  const invalidResponse = await fetch(`${baseUrl}/api/history/not-an-id`, {
    method: "DELETE",
    headers: authHeaders(readerToken)
  });
  assert.equal(invalidResponse.status, 400);

  const forbiddenDelete = await fetch(`${baseUrl}/api/history/${otherId}`, {
    method: "DELETE",
    headers: authHeaders(readerToken)
  });
  assert.equal(forbiddenDelete.status, 404);
  assert.equal(records.some((record) => record._id === otherId), true);

  const ownDelete = await fetch(`${baseUrl}/api/history/${ownId}`, {
    method: "DELETE",
    headers: authHeaders(readerToken)
  });
  assert.equal(ownDelete.status, 200);
  assert.deepEqual(await ownDelete.json(), { success: true });
  assert.equal(records.some((record) => record._id === ownId), false);
});

test("signed session cookies decode only when their signature is valid", () => {
  const request = {
    headers: { cookie: `vani_session=${readerToken}` }
  };
  assert.deepEqual(getSessionUser(request), {
    email: "reader@example.com",
    name: "Reader"
  });

  request.headers.cookie = `vani_session=${tamperToken(readerToken)}`;
  assert.equal(getSessionUser(request), null);
});

test("signup and login issue HttpOnly sessions that logout clears", async () => {
  const credentials = {
    name: "History Test Reader",
    email: `history-test-${process.pid}@example.com`,
    password: "test-password-123"
  };
  const signupResponse = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials)
  });
  assert.equal(signupResponse.status, 201);
  assert.equal((await signupResponse.json()).success, true);
  const signupCookie = signupResponse.headers.get("set-cookie");
  assert.match(signupCookie, /HttpOnly/i);
  assert.match(signupCookie, /SameSite=Lax/i);
  const signedUpCookie = signupCookie.split(";")[0];

  const profileResponse = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: signedUpCookie }
  });
  assert.deepEqual(await profileResponse.json(), {
    user: { email: credentials.email, name: credentials.name }
  });

  const invalidLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: credentials.email, password: "wrong-password" })
  });
  assert.equal(invalidLogin.status, 401);

  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: credentials.email, password: credentials.password })
  });
  assert.equal(loginResponse.status, 200);
  const loginCookie = loginResponse.headers.get("set-cookie");
  assert.match(loginCookie, /HttpOnly/i);

  const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: loginCookie.split(";")[0] }
  });
  assert.equal(logoutResponse.status, 200);
  assert.match(logoutResponse.headers.get("set-cookie"), /Max-Age=0/i);
});
