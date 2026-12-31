import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  invalidateActorCache: vi.fn(),
  invalidateCacheByPrefix: vi.fn(),
  getSupabaseAdmin: vi.fn(),
  writeAuditLog: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/auth-guard", () => ({
  requireActor: mocks.requireActor,
  invalidateActorCache: mocks.invalidateActorCache
}));

vi.mock("@/lib/server/server-cache", () => ({
  invalidateCacheByPrefix: mocks.invalidateCacheByPrefix
}));

vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin
}));

vi.mock("@/lib/server/audit", () => ({
  writeAuditLog: mocks.writeAuditLog
}));

import { DELETE } from "@/app/api/v1/admin/users/[id]/route";

describe("DELETE /api/v1/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "admin-1",
        role: "admin",
        unitId: "unit-1",
        isActive: true
      }
    });
  });

  it("membersihkan penempatan, face enrollment, evidence, & storage sebelum auth.admin.deleteUser", async () => {
    const deletedTables: string[] = [];
    const removedStorage: { bucket: string; keys: string[] }[] = [];
    const deleteUserMock = vi.fn().mockResolvedValue({ error: null });

    mocks.getSupabaseAdmin.mockReturnValue({
      auth: {
        admin: {
          deleteUser: deleteUserMock
        }
      },
      storage: {
        from: (bucket: string) => ({
          remove: async (keys: string[]) => {
            removedStorage.push({ bucket, keys });
            return { data: [], error: null };
          }
        })
      },
      from: (table: string) => ({
        select: (_sel?: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) {
            return {
              eq: async () => ({ count: 0 })
            };
          }
          if (table === "profiles") {
            return {
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "intern-29", full_name: "adha", role: "intern" }
                })
              })
            };
          }
          if (table === "evidence") {
            return {
              eq: async () => ({
                data: [
                  {
                    id: "ev-1",
                    storage_bucket: "attendance-evidence",
                    storage_key: "intern-29/enroll.jpg"
                  }
                ]
              })
            };
          }
          if (table === "internships") {
            return {
              eq: async () => ({
                data: [{ id: "ship-29" }]
              })
            };
          }
          return { eq: async () => ({ data: [] }) };
        },
        update: () => ({
          eq: async () => ({ error: null }),
          in: async () => ({ error: null })
        }),
        delete: () => ({
          eq: async () => {
            deletedTables.push(table);
            return { error: null };
          },
          in: async () => {
            deletedTables.push(table);
            return { error: null };
          }
        })
      })
    });

    const req = new NextRequest("http://localhost:3000/api/v1/admin/users/intern-29", {
      method: "DELETE"
    });
    const res = await DELETE(req, { params: Promise.resolve({ id: "intern-29" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deletedId).toBe("intern-29");

    expect(deletedTables).toContain("internships");
    expect(deletedTables).toContain("face_verification_logs");
    expect(deletedTables).toContain("face_enrollments");
    expect(deletedTables).toContain("evidence");
    expect(removedStorage).toEqual([
      { bucket: "attendance-evidence", keys: ["intern-29/enroll.jpg"] }
    ]);
    expect(deleteUserMock).toHaveBeenCalledWith("intern-29");
    expect(mocks.invalidateActorCache).toHaveBeenCalledWith("intern-29");
    expect(mocks.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "admin_user_deleted", targetId: "intern-29" })
    );
  });
});
