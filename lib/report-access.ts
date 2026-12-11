// S12-03 / S12-05 (Guillaume 11/12) · who reads which safety report, besides the safety desk.
//   · the desk (SM, FSO, Compliance): everything, with the reporter and the analysis;
//   · the Accountable Manager: every report of the entity, read-only and anonymised;
//   · a nominated person (and the ISM): the reports of their domain, read-only and anonymised. The domain of a report is the
//     domain of the hazard of the log it is linked to (Safety › Risks); a report not linked yet belongs to no domain and
//     stays with the desk. The same rule filters MOR / ECCAIRS and Investigations for these profiles;
//   · everyone else: their own reports (My reports).
import type { Session } from "@/lib/session";
import { basePost } from "@/lib/session";
import { isSafetyDesk } from "@/lib/safety";
import { supabaseAdmin } from "@/lib/supabase-admin";

/** The hazard-log domains (lib/risk-shared DOMAINS) a post answers for. */
export const POST_DOMAINS: Record<string, string[]> = {
  NPFO: ["Flight Ops"], NPGO: ["Ground Ops"], NPCT: ["Crew Training"], NPCA: ["CAMO", "Maintenance"], NPMT: ["Maintenance"],
  MAM: ["Maintenance", "CAMO"], RE: ["Maintenance"], RN: ["CAMO"], CFI: ["ATO", "Flight Ops"], HT: ["ATO", "Crew Training"], CTKI: ["ATO"],
  ISM: ["Information security"],
};
export type Reach = "desk" | "entity" | "domain" | "own";
export function domainsOf(s: Session): string[] {
  return [...new Set(s.roles.map(basePost).flatMap((p) => POST_DOMAINS[p] ?? []))];
}
export function reportReach(s: Session): Reach {
  if (isSafetyDesk(s)) return "desk";
  if (s.role === "am") return "entity";
  if ((s.role === "np" || s.role === "ism") && domainsOf(s).length) return "domain";
  return "own";
}
/** The reports this session may read in these entities: null = all of them, else the set of ids (empty for "own"). */
export async function readableReports(s: Session, entities: string[]): Promise<Set<string> | null> {
  const reach = reportReach(s);
  if (reach === "desk" || reach === "entity") return null;
  if (reach === "own" || !entities.length) return new Set();
  const db = supabaseAdmin();
  const { data: hz } = await db.from("hazards").select("id").in("entity", entities).in("domain", domainsOf(s)).limit(5000);
  const ids = ((hz ?? []) as { id: string }[]).map((h) => h.id);
  if (!ids.length) return new Set();
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("hazard_reports").select("report_id").in("hazard_id", ids.slice(i, i + 200));
    for (const r of (data ?? []) as { report_id: string }[]) out.add(r.report_id);
  }
  return out;
}
export async function mayReadReport(s: Session, report: { id: string; entity: string }): Promise<boolean> {
  if (!s.entities.includes(report.entity)) return false;
  const set = await readableReports(s, [report.entity]);
  return set === null || set.has(report.id);
}
