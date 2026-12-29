/**
 * Menjalankan Web Dashboard + API Next.js (web/) dan Mobile App Expo (mobile/) bersamaan di satu terminal.
 * Cara pakai: npm run dev
 */
import { spawn } from "node:child_process";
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

const rootDir = process.cwd();
const webDir = path.join(rootDir, "web");
const mobileDir = path.join(rootDir, "mobile");
const lanIp = detectLanIp();

if (!fs.existsSync(path.join(webDir, ".env.local"))) {
  console.warn("[PERINGATAN] File web/.env.local belum ada. Salin web/.env.example -> web/.env.local terlebih dahulu.");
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
console.log(" [MOBILE] Expo Metro Server + QR Code akan tampil di bawah");
console.log(" Tekan Ctrl+C untuk menghentikan kedua server.");
console.log("=================================================================");

const isWindows = process.platform === "win32";
const npmCmd = isWindows ? "npm.cmd" : "npm";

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
  if (!webProc.killed) webProc.kill();
  if (!mobileProc.killed) mobileProc.kill();
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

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
