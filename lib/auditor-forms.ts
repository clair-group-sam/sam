import { today } from "@/lib/authority";

/* 07/12 · Internal auditors as written in our manuals (Guillaume: « copie ce qu'on a dans notre form sur WM »):
 * ENR-CM-09 « List of qualified auditors and investigators » (one per entity in Web Manuals) and the PRO-CM-04 accreditation checklist
 * kept in each auditor's file. One accreditation per auditor and entity: domains, function, internal / external, date of training,
 * status, date of expiry, the checklist and the CMM's decision. */

export type Criterion = { met: "yes" | "no" | "na" | ""; evidence?: string; remark?: string };
export type Checklist = {
  third_party?: { name?: string; contract?: string; impartiality?: string };
  criteria?: Record<string, Criterion>;
  knowledge?: Record<string, string>;      // domain → "yes" / text
  scope?: Record<string, "yes" | "no" | "">; // domain → accredited or not
  scope_note?: Record<string, string>;
  limitations?: string;
};
export type Accreditation = {
  id: string; auditor_id: string; entity: string; kind: "auditor" | "investigator"; domains: string[]; limitation: string | null; function: string | null; external_org: string | null;
  training_date: string | null; status: "active" | "in_qualification" | "suspended" | "withdrawn"; expiry: string | null; expiry_note: string | null;
  checklist: Checklist; decision: "yes" | "no" | null; decided_on: string | null; decided_by: string | null; list_ref: string | null; source_url: string | null; note: string | null; updated_at: string;
};
export const ACC_STATUS: Record<string, string> = { active: "Active", in_qualification: "In qualification", suspended: "Suspended", withdrawn: "Withdrawn" };
export const ACC_TONE: Record<string, string> = { active: "green", in_qualification: "amber", suspended: "red", withdrawn: "" };

type Form = { title: string; procedure: string; list: string; wm: string; validityMonths: number; auditsPerPeriod: string; fields: string[]; criteria: { key: string; label: string; ref?: string }[]; thirdParty: boolean };
const AJD_CRITERIA = [
  { key: "auditor_training", label: "Internal auditor training (PRO-CM-04 §3.2) or training from an approved external organisation", ref: "MSM 2.3.1.1 B" },
  { key: "cm_sms", label: "Internal compliance and SMS training, or proven knowledge of compliance monitoring", ref: "MSM 5.1.1" },
  { key: "hf", label: "Human Factor training (for audits relevant to CAMO)", ref: "GM2 CAMO.A.305(g)" },
  { key: "experience", label: "Dual audit with the CMM, or proof of auditor experience" },
  { key: "knowledge", label: "Knowledge of the area audited (1 year experience or training)" },
];
const ASF_CRITERIA = [
  { key: "auditor_training", label: "Formation auditeur (PRO-CM-04 §2 ou organisme extérieur reconnu)" },
  { key: "cm_sms", label: "Formation conformité et SGS (MSM §5.1) ou connaissance prouvée" },
  { key: "hf", label: "Formation Facteurs Humains" },
  { key: "experience", label: "Audit en binôme avec le CMM ou preuve d'expérience d'auditeur" },
  { key: "knowledge", label: "Connaissance du domaine audité (1 an d'expérience ou formation)" },
  { key: "independence", label: "Indépendance", ref: "MSM §2.2.1" },
  { key: "external_file", label: "Auditeur externe : CV, formations, acceptation autorité" },
];
export const FORMS: Record<string, Form> = {
  ASJMT: { title: "Internal auditor accreditation checklist", procedure: "PRO-CM-04 Auditors accreditation procedure", list: "ENR-CM-09 List of qualified auditors and investigators", wm: "ASTONJET (MT) › Safety and Compliance › Appendix", validityMonths: 12, auditsPerPeriod: "at least one audit per year", fields: ["OPS", "CAMO", "PART 145", "Management system"], criteria: AJD_CRITERIA, thirdParty: true },
  ASJFR: { title: "Internal auditor accreditation checklist", procedure: "PRO-CM-04 Auditors accreditation procedure", list: "ENR-CM-09 List of qualified auditors and investigators", wm: "ASTONJET (FR) › Safety and Compliance › Annex", validityMonths: 12, auditsPerPeriod: "at least one audit per year", fields: ["OPS", "CAMO", "PART 145", "Management system"], criteria: AJD_CRITERIA, thirdParty: true },
  ASFFR: { title: "Accréditation auditeur", procedure: "PRO-CM-04 (Astonfly)", list: "ENR-CM-09 List of qualified auditors", wm: "ASTONFLY (FR) › Safety and Compliance › Annex", validityMonths: 24, auditsPerPeriod: "au moins un audit par cycle de 24 mois", fields: ["ATO-ORG", "ATO-SG", "ATO-NCO", "FSTD-ORG", "FSTD-ENT", "SUB"], criteria: ASF_CRITERIA, thirdParty: false },
  ASTFR: { title: "Auditor accreditation", procedure: "CAE §B.2 (organisational review)", list: "List of qualified auditors", wm: "—", validityMonths: 12, auditsPerPeriod: "the yearly organisational review", fields: ["CAE", "Management system"], criteria: AJD_CRITERIA.filter((c) => c.key !== "hf"), thirdParty: true },
};
export const formOf = (entity: string) => FORMS[entity] ?? FORMS.ASJMT;

/** Scope of the form → domains of the register (used by the eligibility check of an audit). */
const DOMAIN_OF: Record<string, string> = { OPS: "OPS", CAMO: "CAMO", "PART 145": "Part-145", "Management system": "Management system", "ATO-ORG": "ATO", "ATO-NCO": "ATO", "ATO-SG": "Management system", "FSTD-ORG": "FSTD", "FSTD-ENT": "FSTD", SUB: "Subcontractors", CAE: "CAE" };
export const registerDomain = (field: string) => DOMAIN_OF[field] ?? field;

/** Accreditation follow-up: valid N months from the decision (PRO-CM-04 §4-5); a postholder (« NIL ») has no expiry; renewal needs an audit in the period. */
export function accreditationState(a: Pick<Accreditation, "status" | "decided_on" | "expiry" | "expiry_note" | "entity" | "decision">, auditsInPeriod: number, t0 = today()): { until: string | null; tone: "green" | "amber" | "red" | ""; label: string } {
  if (a.status !== "active") return { until: null, tone: a.status === "in_qualification" ? "amber" : "red", label: ACC_STATUS[a.status] ?? a.status };
  const nil = /^NIL/i.test(a.expiry_note ?? "");
  const months = formOf(a.entity).validityMonths;
  let until = a.expiry;
  if (!until && !nil && a.decided_on) { const d = new Date(a.decided_on + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + months); until = d.toISOString().slice(0, 10); }
  if (nil) return { until: null, tone: "green", label: a.expiry_note ?? "NIL" };
  if (!until) return { until: null, tone: "amber", label: "no accreditation date" };
  const days = Math.round((Date.parse(until) - Date.parse(t0)) / 86_400_000);
  if (days < 0) return { until, tone: "red", label: "accreditation lapsed" };
  if (days <= 60) return { until, tone: "amber", label: auditsInPeriod ? "renewal due, audit done" : "renewal due, no audit in the period" };
  return { until, tone: "green", label: "valid" };
}

/** What keeps an accreditation file from being complete (shown in red in the register). */
export function accreditationGaps(a: Accreditation, docs: number): string[] {
  const f = formOf(a.entity); const c = a.checklist ?? {}; const g: string[] = [];
  if (a.kind === "investigator") return g;
  if (!a.decision) g.push("no accreditation decision");
  const open = f.criteria.filter((k) => !c.criteria?.[k.key]?.met);
  if (open.length) g.push(`${open.length} criteria not filled`);
  if (f.thirdParty && a.external_org && !(c.third_party?.contract && c.third_party?.impartiality)) g.push("third-party contract / impartiality not verified");
  if (!docs) g.push("no certificate in the file");
  if (!a.training_date) g.push("no date of training");
  return g;
}
