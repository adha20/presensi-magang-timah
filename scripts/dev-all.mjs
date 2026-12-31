/**
 * Menjalankan Backend API (backend/ :3000), Web Dashboard (web/ :3001),
 * Mobile App Expo (mobile/), dan microservice FastAPI opsional (face-service/ :8000)
 * secara bersamaan di satu terminal.
 * Cara pakai: npm run dev
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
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

function isHostPortBusy(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.unref();
    tester.once("error", (err) => {
      if (err && (err.code === "EADDRINUSE" || err.code === "EACCES")) {
        resolve(true);
      } else {
        resolve(false);
      }
    });
    tester.once("listening", () => {
      tester.close(() => resolve(false));
    });
    tester.listen(port, host);
  });
}

async function isPortBusy(port) {
  for (const host of ["0.0.0.0", "127.0.0.1", "::"]) {
    if (await isHostPortBusy(port, host)) {
      return true;
    }
  }
  return false;
}

const isWindows = process.platform === "win32";

function spawnNpm(args, options) {
  if (isWindows) {
    return spawn("cmd.exe", ["/d", "/s", "/c", "npm", ...args], options);
  }
  return spawn("npm", args, options);
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  if (isWindows) {
    try {
      spawnSync("taskkill", ["/pid", String(proc.pid), "/t", "/f"], { stdio: "ignore" });
      return;
    } catch {
      // Lanjut fallback kill biasa jika taskkill gagal
    }
  }
  if (!proc.killed) {
    try {
      proc.kill("SIGTERM");
    } catch {
      // Abaikan jika proses sudah berhenti
    }
  }
}

const rootDir = process.cwd();
const backendDir = path.join(rootDir, "backend");
const webDir = path.join(rootDir, "web");
const mobileDir = path.join(rootDir, "mobile");
const faceDir = path.join(rootDir, "face-service");
const lanIp = detectLanIp();
const pythonCmd = detectPythonCommand(faceDir);

const requiredPorts = [
  { port: 3000, label: "Backend API" },
  { port: 3001, label: "Web Dashboard" },
  { port: 8081, label: "Mobile Expo Metro" },
  ...(pythonCmd ? [{ port: 8000, label: "Face Service FastAPI" }] : [])
];

const busyPorts = [];
for (const entry of requiredPorts) {
  if (await isPortBusy(entry.port)) {
    busyPorts.push(entry);
  }
}

if (busyPorts.length > 0) {
  console.error("\n[GAGAL] Port berikut masih dipakai oleh proses sebelumnya:");
  for (const item of busyPorts) {
    console.error(`  - Port ${item.port} (${item.label})`);
  }
  console.error("\nTutup terminal server lain yang masih berjalan, atau bersihkan dengan perintah ini lalu ulangi `npm run dev`:");
  if (isWindows) {
    console.error(
      "  Get-NetTCPConnection -LocalPort 3000,3001,8000,8081 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 4 } | ForEach-Object { Stop-Process -Id $_ -Force }\n"
    );
  } else {
    console.error("  lsof -ti :3000,:3001,:8000,:8081 | xargs kill -9\n");
  }
  process.exit(1);
}

if (!fs.existsSync(path.join(backendDir, ".env.local"))) {
  console.warn("[PERINGATAN] File backend/.env.local belum ada. Salin backend/.env.example -> backend/.env.local lalu isi kredensial Supabase & Face++.");
}
if (!fs.existsSync(path.join(webDir, ".env.local"))) {
  console.warn("[PERINGATAN] File web/.env.local belum ada. Salin web/.env.example -> web/.env.local lalu isi key publik Supabase & NEXT_PUBLIC_API_BASE_URL=http://localhost:3000.");
}
if (!fs.existsSync(path.join(mobileDir, ".env"))) {
  console.warn(
    `[PERINGATAN] File mobile/.env belum ada. Salin mobile/.env.example -> mobile/.env lalu isi EXPO_PUBLIC_API_BASE_URL=http://${lanIp}:3000`
  );
}

console.log("=================================================================");
console.log(" Magang TIMAH — Backend API + Web Dashboard + Mobile Expo");
console.log("-----------------------------------------------------------------");
console.log(" [BACKEND] http://localhost:3000  (API /api/v1/*)");
console.log(` [API HP]  http://${lanIp}:3000`);
console.log(" [WEB]     http://localhost:3001  (Dashboard Admin & Mentor)");
if (pythonCmd) {
  console.log(" [FACE]    http://127.0.0.1:8000 (FastAPI P2 aktif)");
} else {
  console.log(" [FACE]    Mode langsung Backend API -> Face++ (face-service nonaktif)");
}
console.log(" [MOBILE]  Expo Metro Server + QR Code akan tampil di bawah");
console.log(" Tekan Ctrl+C untuk menghentikan seluruh server.");
console.log("=================================================================");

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

const backendProc = spawnNpm(["run", "dev"], {
  cwd: backendDir,
  stdio: ["ignore", "pipe", "pipe"]
});

prefixLines(backendProc.stdout, "\x1b[32m[BACKEND]\x1b[0m");
prefixLines(backendProc.stderr, "\x1b[32m[BACKEND]\x1b[0m");

const webProc = spawnNpm(["run", "dev"], {
  cwd: webDir,
  stdio: ["ignore", "pipe", "pipe"]
});

prefixLines(webProc.stdout, "\x1b[36m[WEB]\x1b[0m");
prefixLines(webProc.stderr, "\x1b[36m[WEB]\x1b[0m");

const mobileProc = spawnNpm(["run", "start"], {
  cwd: mobileDir,
  stdio: "inherit"
});

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  killProcessTree(faceProc);
  killProcessTree(backendProc);
  killProcessTree(webProc);
  killProcessTree(mobileProc);
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("SIGBREAK", () => shutdown(0));

backendProc.on("exit", (code) => {
  console.log(`\n[BACKEND] Berhenti dengan kode ${code ?? 0}.`);
  shutdown(code ?? 0);
});

webProc.on("exit", (code) => {
  console.log(`\n[WEB] Berhenti dengan kode ${code ?? 0}.`);
  shutdown(code ?? 0);
});

mobileProc.on("exit", (code) => {
  console.log(`\n[MOBILE] Berhenti dengan kode ${code ?? 0}.`);
  shutdown(code ?? 0);
});
