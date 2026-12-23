const express = require("express");
const http = require("http");
const path = require("path");

const app = express();
const publicDir = path.join(__dirname, "public");
const frontendPort = Number(process.env.FRONTEND_PORT || 3000);
const backendUrl = new URL(process.env.BACKEND_URL || "http://127.0.0.1:5000");

app.use("/api", (req, res) => {
  const proxyRequest = http.request({
    protocol: backendUrl.protocol,
    hostname: backendUrl.hostname,
    port: backendUrl.port,
    method: req.method,
    path: req.originalUrl,
    headers: { ...req.headers, host: backendUrl.host }
  }, (proxyResponse) => {
    res.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
    proxyResponse.pipe(res);
  });

  proxyRequest.on("error", (error) => {
    res.status(502).json({
      error: `Backend is unavailable: ${error.message}`
    });
  });

  req.pipe(proxyRequest);
});

app.use(express.static(publicDir, { index: false }));

app.get("/", (req, res) => {
  res.sendFile(path.join(publicDir, "login.html"));
});

app.get("/index.html", (req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.use((req, res) => {
  res.status(404).send("Page not found.");
});

app.listen(frontendPort, () => {
  console.log(`Frontend is running at http://localhost:${frontendPort}`);
  console.log(`Proxying API requests to ${backendUrl.origin}`);
});
