import type { SupabaseClient } from "@supabase/supabase-js";
import type { Authority } from "@/lib/claude-brief";
/** 12/12 · the authorities and how they receive an application (References › Authorities). */
export async function loadAuthorities(db: SupabaseClient): Promise<Map<string, Authority>> {
  const { data } = await db.from("authorities").select("*").order("code");
  return new Map(((data ?? []) as Authority[]).map((a) => [a.code, a]));
}
