import type { SupabaseClient } from "@supabase/supabase-js";

/* The post a person holds in an organisation, read in NP management › Posts & org chart (09/12, Guillaume): the lists of auditors and
 * investigators show the function the org chart gives, and put the manager of the function first, the deputy next, the others after. */
export type PostRow = { entity: string; code: string; title: string; holder_person: string | null; holder_name: string | null; deputy_person: string | null; deputy_name: string | null };
const fold = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").trim();
const sameName = (a: string | null | undefined, b: string | null | undefined) => { if (!a || !b) return false; const A = new Set(fold(a).split(" ").filter(Boolean)), B = new Set(fold(b).split(" ").filter(Boolean)); return A.size > 1 && B.size > 1 && ([...A].every((w) => B.has(w)) || [...B].every((w) => A.has(w))); };

export async function loadPosts(db: SupabaseClient, entities: string[]): Promise<PostRow[]> {
  if (!entities.length) return [];
  const { data } = await db.from("np_posts").select("entity,code,title,holder_person,holder_name,deputy_person,deputy_name").in("entity", entities).order("ord");
  return (data ?? []) as PostRow[];
}
/** The posts of a person in an entity: held, then deputised. Matched by the person when the post names one, else by the name written. */
export function postsOfPerson(posts: PostRow[], entity: string, personId: string | null | undefined, name: string | null | undefined): { code: string; title: string; seat: "holder" | "deputy" }[] {
  const out: { code: string; title: string; seat: "holder" | "deputy" }[] = [];
  for (const p of posts.filter((x) => x.entity === entity)) {
    if ((personId && p.holder_person === personId) || (!p.holder_person && sameName(p.holder_name, name))) out.push({ code: p.code.toUpperCase(), title: p.title, seat: "holder" });
    else if ((personId && p.deputy_person === personId) || (!p.deputy_person && sameName(p.deputy_name, name))) out.push({ code: p.code.toUpperCase(), title: p.title, seat: "deputy" });
  }
  return out.sort((a, b) => (a.seat === "holder" ? 0 : 1) - (b.seat === "holder" ? 0 : 1));
}
/** 0 = holds one of the posts asked for (CMM, SM…), 1 = deputises one, 2 = the others. Read in the org chart; when it does not name
 *  the person, the function written on the line is read instead ("CMM/SM Auditor", "Deputy SM"). */
export function rankInFunction(mine: { code: string; seat: "holder" | "deputy" }[], written: string | null | undefined, codes: string[]): number {
  const hit = mine.filter((p) => codes.some((c) => p.code === c || p.code.startsWith(c)));
  if (hit.some((p) => p.seat === "holder")) return 0; if (hit.length) return 1;
  const w = (written ?? "").toUpperCase(); const named = codes.some((c) => new RegExp(`(^|[^A-Z])${c}([^A-Z]|$)`).test(w));
  if (!named) return 2;
  return /DEPUTY|ADJOINT|SUPPL/.test(w) ? 1 : 0;
}
/** The function to show: what the org chart says when it names the person, else what is written on the line. */
export function functionShown(mine: { code: string; title: string; seat: "holder" | "deputy" }[], written: string | null | undefined, first: string[] = []): string {
  // someone who holds several posts is shown with the one the list is about (CMM for the auditors, SM for the investigators)
  const own = mine.filter((p) => first.some((c) => p.code === c)); if (own.length) mine = own;
  return mine.length ? mine.map((p) => (p.seat === "deputy" ? `Deputy, ${p.title}` : p.title)).join("; ") : written ?? "—";
}
