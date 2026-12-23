const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");

process.env.GEMINI_API_KEY = "test-key";

const originalFetch = globalThis.fetch;
const upstreamRequests = [];
globalThis.fetch = async (url, options) => {
  assert.equal(
    url,
    "https://generativelanguage.googleapis.com/v1beta/interactions"
  );
  assert.equal(options.headers["x-goog-api-key"], "test-key");
  upstreamRequests.push(JSON.parse(options.body));

  return new Response(JSON.stringify({
    steps: [{
      type: "model_output",
      content: [{
        type: "audio",
        data: Buffer.from([1, 2, 3, 4]).toString("base64")
      }]
    }]
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
};

const app = require("../backend/src/server");
const localFetch = originalFetch;
let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  globalThis.fetch = originalFetch;
});

test("generates audio for each configured language code", async () => {
  const languages = [
    ["en-IN", "English"],
    ["hi-IN", "Hindi"],
    ["or-IN", "Odia"],
    ["sa-IN", "Sanskrit"],
    ["pa-IN", "Punjabi"],
    ["ur-PK", "Urdu"]
  ];

  for (const [language, name] of languages) {
    const response = await localFetch(`${baseUrl}/api/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `Test phrase for ${name}.`, language })
    });

    assert.equal(response.status, 200, name);
    assert.match(response.headers.get("content-type"), /audio\/wav/);
    const wav = Buffer.from(await response.arrayBuffer());
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(40), 4);

    const request = upstreamRequests.at(-1);
    const textPart = request.input[0].content[0];
    assert.equal(request.model, "gemini-3.8-flash-tts");
    assert.ok(textPart.annotations[0].style.includes(`${name} (${language})`));
  }
});

test("rejects unknown languages without calling Gemini", async () => {
  const callCount = upstreamRequests.length;
  for (const language of ["en-US", "__proto__", "toString"]) {
    const response = await localFetch(`${baseUrl}/api/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Test.", language })
    });

    assert.equal(response.status, 400);
  }
  assert.equal(upstreamRequests.length, callCount);
});

test("chunks long text and returns a combined WAV", async () => {
  const callCount = upstreamRequests.length;
  const response = await localFetch(`${baseUrl}/api/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "word ".repeat(1800),
      language: "hi-IN"
    })
  });

  assert.equal(response.status, 200);
  assert.equal(upstreamRequests.length - callCount, 3);
  const wav = Buffer.from(await response.arrayBuffer());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(40), 12);
});
