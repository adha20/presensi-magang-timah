/**
 * Script seeder akun simulasi (Admin, Mentor, Peserta A, Peserta B) melalui Supabase Auth Admin API.
 * Jalankan setelah 001_schema.sql, 002_rls.sql, 003_storage.sql, dan seed_demo.sql selesai dieksekusi:
 *   npm run seed:demo
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import type { SupabaseClient } from "../backend/node_modules/@supabase/supabase-js";

const require = createRequire(import.meta.url);
const { createClient } = require("../backend/node_modules/@supabase/supabase-js") as typeof import("../backend/node_modules/@supabase/supabase-js");

function loadEnvLocal() {
  const candidates = [
    path.resolve(process.cwd(), "backend", ".env.local"),
    path.resolve(process.cwd(), "web", ".env.local"),
    path.resolve(process.cwd(), ".env.local")
  ];
  const envPath = candidates.find((p) => fs.existsSync(p));
  if (!envPath) {
    throw new Error("File backend/.env.local belum ditemukan. Salin backend/.env.example menjadi backend/.env.local terlebih dahulu.");
  }
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const k = trimmed.slice(0, eqIdx).trim();
    const v = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

async function ensureDemoUser(
  db: SupabaseClient,
  user: {
    email: string;
    password: string;
    fullName: string;
    role: "admin" | "mentor" | "intern";
    unitId: string;
    internCode?: string;
  }
): Promise<string> {
  const { data: listData } = await db.auth.admin.listUsers();
  const existing = listData?.users?.find((u) => u.email?.toLowerCase() === user.email.toLowerCase());

  let userId = existing?.id;
  if (!userId) {
    const { data: created, error } = await db.auth.admin.createUser({
      email: user.email,
      password: user.password,
      email_confirm: true
    });
    if (error || !created.user) {
      throw new Error(`Gagal membuat user ${user.email}: ${error?.message}`);
    }
    userId = created.user.id;
  }

  const { error: profErr } = await db.from("profiles").upsert({
    id: userId,
    full_name: user.fullName,
    email: user.email,
    role: user.role,
    unit_id: user.unitId,
    intern_code: user.internCode ?? null,
    is_active: true
  });
  if (profErr) {
    throw new Error(`Gagal menyimpan profil ${user.email}: ${profErr.message}`);
  }
  return userId;
}

async function main() {
  loadEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const db = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const unitId = "11111111-1111-1111-1111-111111111111";
  const officeLocId = "22222222-2222-2222-2222-222222222201";

  const adminId = await ensureDemoUser(db, {
    email: "admin@timah-demo.local",
    password: "DemoPassword123!",
    fullName: "Admin ICT PT TIMAH",
    role: "admin",
    unitId
  });

  const mentorId = await ensureDemoUser(db, {
    email: "mentor@timah-demo.local",
    password: "DemoPassword123!",
    fullName: "Pak Ridha (Mentor ICT)",
    role: "mentor",
    unitId
  });

  const internAId = await ensureDemoUser(db, {
    email: "peserta-a@timah-demo.local",
    password: "DemoPassword123!",
    fullName: "Nara Putri (Peserta A)",
    role: "intern",
    unitId,
    internCode: "PKL-2026-001"
  });

  const internBId = await ensureDemoUser(db, {
    email: "peserta-b@timah-demo.local",
    password: "DemoPassword123!",
    fullName: "Arif Pratama (Peserta B)",
    role: "intern",
    unitId,
    internCode: "PKL-2026-002"
  });

  const { data: existingA } = await db.from("internships").select("id").eq("intern_id", internAId).limit(1);
  if (!existingA || existingA.length === 0) {
    await db.from("internships").insert({
      intern_id: internAId,
      mentor_id: mentorId,
      unit_id: unitId,
      base_location_id: officeLocId,
      start_date: "2026-12-21",
      end_date: "2027-01-30"
    });
  }

  const { data: existingB } = await db.from("internships").select("id").eq("intern_id", internBId).limit(1);
  if (!existingB || existingB.length === 0) {
    await db.from("internships").insert({
      intern_id: internBId,
      mentor_id: mentorId,
      unit_id: unitId,
      base_location_id: officeLocId,
      start_date: "2026-12-21",
      end_date: "2027-01-30"
    });
  }

  console.log("Seeder akun simulasi selesai:");
  console.log("  Admin     :", adminId, "(admin@timah-demo.local)");
  console.log("  Mentor    :", mentorId, "(mentor@timah-demo.local)");
  console.log("  Peserta A :", internAId, "(peserta-a@timah-demo.local)");
  console.log("  Peserta B :", internBId, "(peserta-b@timah-demo.local)");
  console.log("  Password  : DemoPassword123!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
