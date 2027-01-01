import type { AuthenticatedActor } from "./auth-guard";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "./server-cache";
import { getSupabaseAdmin } from "./supabase-admin";

/**
 * Mengembalikan daftar unit_id yang boleh dilihat aktor:
 * - admin: null (semua unit)
 * - mentor: unit profil mentor + seluruh unit peserta bimbingannya pada tabel internships
 * - intern: unit profil peserta + seluruh unit penempatan peserta
 */
export async function resolveActorUnitScope(actor: AuthenticatedActor): Promise<string[] | null> {
  if (actor.role === "admin") {
    return null;
  }

  return getOrLoadWithCache({
    key: `actor:unit-scope:${actor.role}:${actor.id}`,
    ttlMs: 30_000,
    loader: async () => {
      const unitIds = new Set<string>();
      if (actor.unitId) {
        unitIds.add(actor.unitId);
      }

      const db = getSupabaseAdmin();
      const column = actor.role === "mentor" ? "mentor_id" : "intern_id";
      const { data: placements } = await db
        .from("internships")
        .select("unit_id")
        .eq(column, actor.id);

      for (const row of placements ?? []) {
        if (row.unit_id) {
          unitIds.add(row.unit_id);
        }
      }

      return Array.from(unitIds);
    }
  });
}

export function buildActorUnitCacheKey(prefix: string, actor: AuthenticatedActor): string {
  return actor.role === "admin"
    ? `${prefix}:all`
    : `${prefix}:actor:${actor.role}:${actor.id}`;
}

export function invalidateUnitScopeReferenceCaches(): void {
  invalidateCacheByPrefix("admin:units:");
  invalidateCacheByPrefix("admin:schedules:");
  invalidateCacheByPrefix("admin:holidays:");
  invalidateCacheByPrefix("intern:placement:");
  invalidateCacheByPrefix("actor:unit-scope:");
}
