/**
 * Menjalankan Web Dashboard + API Next.js (web/), Mobile App Expo (mobile/),
 * dan microservice FastAPI opsional (face-service/) bersamaan di satu terminal.
 * Cara pakai: npm run dev
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function detectLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] ?? []) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "127.0.0.1";
}

function prefixLines(stream, prefix) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const parts = buffer.split(/\r?\n/);
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      if (line.trim().length > 0) {
        console.log(`${prefix} ${line}`);
      }
    }
  });
}

function detectPythonCommand(faceDir) {
  if (!fs.existsSync(path.join(faceDir, ".env"))) {
    return null;
  }
  const candidates = process.platform === "win32" ? ["python", "py"] : ["python3", "python"];
  for (const cmd of candidates) {
    const check = spawnSync(cmd, ["-c", "import fastapi, uvicorn, httpx, pydantic, python_multipart"], {
      stdio: "ignore"
    });
    if (check.status === 0) {
      return cmd;
    }
  }
  return null;
}

const rootDir = process.cwd();
const webDir = path.join(rootDir, "web");
const mobileDir = path.join(rootDir, "mobile");
const faceDir = path.join(rootDir, "face-service");
const lanIp = detectLanIp();
const pythonCmd = detectPythonCommand(faceDir);

if (!fs.existsSync(path.join(webDir, ".env.local"))) {
  console.warn("[PERINGATAN] File web/.env.local belum ada. Salin web/.env.example -> web/.env.local lalu isi kredensial Supabase.");
}
if (!fs.existsSync(path.join(mobileDir, ".env"))) {
  console.warn(
    `[PERINGATAN] File mobile/.env belum ada. Salin mobile/.env.example -> mobile/.env lalu isi EXPO_PUBLIC_API_BASE_URL=http://${lanIp}:3000`
  );
}

console.log("=================================================================");
console.log(" Magang TIMAH — Web Dashboard + Backend API + Mobile Expo");
console.log("-----------------------------------------------------------------");
console.log(" [WEB]    http://localhost:3000");
console.log(` [API HP] http://${lanIp}:3000`);
if (pythonCmd) {
  console.log(" [FACE]   http://127.0.0.1:8000 (FastAPI P2 aktif)");
} else {
  console.log(" [FACE]   Mode langsung Next.js (face-service/.env atau Python belum aktif)");
}
console.log(" [MOBILE] Expo Metro Server + QR Code akan tampil di bawah");
console.log(" Tekan Ctrl+C untuk menghentikan seluruh server.");
console.log("=================================================================");

const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

let faceProc = null;
if (pythonCmd) {
  faceProc = spawn(
    pythonCmd,
    ["-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"],
    {
      cwd: faceDir,
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  prefixLines(faceProc.stdout, "\x1b[35m[FACE]\x1b[0m");
  prefixLines(faceProc.stderr, "\x1b[35m[FACE]\x1b[0m");
}

const webProc = spawn(npmCmd, ["run", "dev"], {
  cwd: webDir,
  shell: isWindows,
  stdio: ["ignore", "pipe", "pipe"]
});

prefixLines(webProc.stdout, "\x1b[36m[WEB]\x1b[0m");
prefixLines(webProc.stderr, "\x1b[36m[WEB]\x1b[0m");

const mobileProc = spawn(npmCmd, ["run", "start"], {
  cwd: mobileDir,
  shell: isWindows,
  stdio: "inherit"
});

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (faceProc && !faceProc.killed) faceProc.kill();
  if (!webProc.killed) webProc.kill();
  if (!mobileProc.killed) mobileProc.kill();
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

if (faceProc) {
  faceProc.on("exit", (code) => {
    if (!shuttingDown && code !== 0) {
      console.warn(
        `[FACE] Layanan FastAPI berhenti (kode ${code ?? 1}); Next.js tetap berjalan via fallback Face++.`
      );
    }
  });
}

webProc.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[WEB] Berhenti dengan kode ${code ?? 0}.`);
    shutdown(code ?? 1);
  }
});

mobileProc.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[MOBILE] Berhenti dengan kode ${code ?? 0}.`);
    shutdown(code ?? 1);
  }
});
