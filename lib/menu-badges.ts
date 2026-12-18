import type { SupabaseClient } from "@supabase/supabase-js";
import { morClock } from "@/lib/safety";
import { isTestData } from "@/lib/testdata";

/* 09/12 (Guillaume) · small coloured counts next to a menu entry: red = past its date, orange = our turn, blue = with someone else
 * (the authority, Compliance's review, a verification). Only non-zero colours show; the title gives the detail. */
export type Badge = { red: number; orange: number; blue: number; tip: string };
const t0 = () => new Date().toISOString().slice(0, 10);
const COMPLIANCE_SRC = ["finding", "audit"];

export async function menuBadges(db: SupabaseClient, ents: string[], show: { find: boolean; occ: boolean; acts: boolean }): Promise<Record<string, Badge>> {
  if (!ents.length) return {};
  const today = t0(); const now = Date.now();
  const [fd, rp, ac] = await Promise.all([
    show.find ? db.from("findings").select("status,due,level,source,authority_rca,authority_pac,authority_proof").in("entity", ents).not("status", "in", "(closed,cancelled)").limit(5000) : Promise.resolve({ data: [] }),
    show.occ ? db.from("reports").select("received_at,status,mor_filed_at,history,headline,report_analysis(mor_status,confirmed_at)").in("entity", ents).neq("status", "closed").limit(3000) : Promise.resolve({ data: [] }),
    show.acts ? db.from("safety_actions").select("status,due,module,source_kind,finding_id").in("entity", ents).in("status", ["open", "in_progress", "done"]).limit(5000) : Promise.resolve({ data: [] }),
  ]);
  const out: Record<string, Badge> = {};
  // Findings, internal and authority: blue = with the authority (its decision awaited) or with Compliance (review, closure); red = past due on our side; orange = the rest of our turn
  const F = (fd.data ?? []) as { status: string; due: string | null; level: string; source: string; authority_rca: string | null; authority_pac: string | null; authority_proof: string | null }[];
  if (show.find) { const blue = (f: typeof F[number]) => (f.source === "authority" && [f.authority_rca, f.authority_pac, f.authority_proof].includes("awaiting")) || ["review", "closure_requested"].includes(f.status);
    const b = { red: 0, orange: 0, blue: 0 }; for (const f of F) { if (blue(f)) b.blue++; else if (f.level !== "obs" && f.due && f.due < today) b.red++; else b.orange++; }
    out["comp/find"] = { ...b, tip: `${b.orange} for us to answer, ${b.blue} with the authority or awaiting closure, ${b.red} past due` }; }
  // Occurrences: red = the 72 h MOR clock run out, orange = to acknowledge, blue = open, being handled
  if (show.occ) { type R = { received_at: string; status: string; mor_filed_at: string | null; history?: boolean | null; headline: string; report_analysis: unknown };
    const b = { red: 0, orange: 0, blue: 0 };
    for (const r of ((rp.data ?? []) as R[]).filter((x) => !isTestData(x.headline))) { const a = (Array.isArray(r.report_analysis) ? r.report_analysis[0] : r.report_analysis) as { mor_status: string | null; confirmed_at: string | null } | null;
      const c = morClock(r.received_at, r.mor_filed_at, a?.confirmed_at ? a.mor_status : null, now, !!r.history);
      if (c.state === "late") b.red++; else if (r.status === "received") b.orange++; else b.blue++; }
    out["safe/reports"] = { ...b, tip: `${b.orange} to acknowledge, ${b.blue} being handled, ${b.red} past the 72 h MOR clock` }; }
  // Actions: red = past due, orange = open, blue = done, to verify — per menu (compliance, safety, all)
  if (show.acts) { type A = { status: string; due: string | null; module: string; source_kind: string; finding_id: string | null };
    const isComp = (a: A) => COMPLIANCE_SRC.includes(a.source_kind) || !!a.finding_id || a.module === "compliance";
    const count = (L: A[]) => { const b = { red: 0, orange: 0, blue: 0 }; for (const a of L) { if (a.status === "done") b.blue++; else if (a.due && a.due < today) b.red++; else b.orange++; } return { ...b, tip: `${b.orange} open, ${b.blue} done to verify, ${b.red} past due` }; };
    const A = (ac.data ?? []) as A[];
    out["comp/actions"] = count(A.filter(isComp)); out["safe/actions"] = count(A.filter((a) => a.module === "safety" && !isComp(a))); out["home/actions"] = count(A); }
  return out;
}
