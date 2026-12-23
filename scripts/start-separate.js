const { spawn } = require("child_process");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const processes = [
  {
    name: "backend",
    command: process.execPath,
    args: [path.join(rootDir, "backend", "src", "server.js")]
  },
  {
    name: "frontend",
    command: process.execPath,
    args: [path.join(rootDir, "frontend", "server.js")],
    env: { FRONTEND_PORT: "3000", BACKEND_URL: "http://127.0.0.1:5000" }
  }
];

const children = processes.map(({ name, command, args, env }) => {
  const child = spawn(command, args, {
    cwd: rootDir,
    env: { ...process.env, ...env },
    stdio: "inherit"
  });

  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.error(`${name} exited with code ${code}`);
    }
  });

  return child;
});

function shutdown() {
  for (const child of children) {
    child.kill();
  }
  process.exit();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
