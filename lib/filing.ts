/* 16/12/2026 (Guillaume, T7-AVG) · every application of a project has its work in Tasks: one task « Prepare and file <forms> to
 * <authority>: <object> », owned by the post of the application, due on its « to send » date, waiting for what the application
 * waits for, and the application then waits for it (so the filing counts in the durations and the critical path). A task that
 * already does this work (« File San Marino CofA… », right next to its application) is linked instead of creating a second one.
 * Pure functions (no import but the plate reader): tested in tests/. Nothing here changes a status. */
import { plateOf } from "./app-plate.ts";

/** Official titles of the San Marino CAA forms (smar.aero › Forms, read 15/12/2026). The plate of an application shows these. */
export const SMAR_FORMS: Record<string, string> = {
  "SM 01": "Application for Registration of Aircraft", "SM 01A": "Ultimate Beneficial Owner (UBO) Declaration Form",
  "SM 02": "Application for the Issue of a C of A", "SM 03": "Application for Minimum Equipment List Approval",
  "SM 04": "Application for Designated Airspace Approval (GA)", "SM 05": "Application for All Weather Operation Approval (GA)",
  "SM 06": "Application for Electronic Flight Bag Approval", "SM 09": "Application for 406 Mhz ELT Registration",
  "SM 13": "Maintenance Programme Declaration and CAA Acceptance", "SM 15": "Application for Flight Crew Licence Validation",
  "SM 16": "Application for Maintenance Engineer Licence Validation", "SM 21": "Operation Manual Compliance Declaration",
  "SM 27": "Application for Domiciled Representative", "SM 30": "Application for CPDLC Approval",
  "SM 64A": "Application for a Nominated Airworthiness Coordinator", "SM 76A": "CAR OPS 2A Instruments and Equipment Compliance Statement",
  "SM 100": "Application for a Change of Radio Installation", "SM 113": "Application for Change of Aircraft Details", "SM 138": "Application for PBCS",
};
const norm = (code: string) => code.toUpperCase().replace(/^SM\s*/, "SM ").replace(/\s+/g, " ").trim();
/** The official title of a form, without « Application for (a / the) »: « SM 64A » → « Nominated Airworthiness Coordinator ». */
export function officialName(code: string): string | null {
  const t = SMAR_FORMS[norm(code)]; if (!t) return null;
  const x = t.replace(/^Application for (?:an? |the )?/i, "");
  return x.charAt(0).toUpperCase() + x.slice(1);
}
/** The forms of an application, one per sub-item to tick: « SM 09 · SM 76A · SM 100 » → three. */
export function formsOf(title: string, fallback = ""): string[] { const { plate } = plateOf(title, fallback); return plate ? plate.split(" · ").map((x) => x.trim()).filter(Boolean) : []; }
/** The name shown for an application: the official title when it is one form the catalogue knows, else the name it was given. */
export function appName(title: string, fallback = ""): string { const { plate, name } = plateOf(title, fallback); const f = plate.split(" · "); return (f.length === 1 && officialName(f[0])) || name; }

export type FTask = { id: string; title: string; status: string; owner_role: string | null; link_kind: string | null; for_app?: string | null; kind?: string | null };
export type FDep = { task_id: string; depends_on: string };
/** « Prepare and file SM 64A to SMAR: Nominated Airworthiness Coordinator ». */
export function filingTitle(app: { title: string; link_ref?: string | null }, authority: string): string {
  const { plate } = plateOf(app.title, app.link_ref ?? authority);
  return `Prepare and file ${plate} to ${authority}: ${appName(app.title, app.link_ref ?? authority)}`.slice(0, 200);
}
const FILING = /^(file|submit|send|lodge)\b/i; // « Prepare … » tasks are the preparation the application waits for, not its filing (16/12, T7AVG-021)
export type FilingRow = { app: FTask; mode: "linked" | "link" | "create"; task?: FTask };
/** For each application: its filing task when one is linked; else a task right next to it (it waits for the application, or the
 *  application waits for it) whose title says it files something, to link; else a task to create. One task per application. */
export function filingPlan(tasks: FTask[], deps: FDep[]): FilingRow[] {
  const apps = tasks.filter((t) => t.link_kind === "authority_file"); const used = new Set<string>(); const out: FilingRow[] = [];
  for (const a of apps) { const t = tasks.find((x) => x.for_app === a.id); if (t) { used.add(t.id); out.push({ app: a, mode: "linked", task: t }); } }
  for (const a of apps) {
    if (out.some((r) => r.app.id === a.id)) continue;
    // a task that files and waits for the application (« File San Marino CofA ») or, before it, one that files one of its forms
    const after = new Set(deps.filter((d) => d.depends_on === a.id).map((d) => d.task_id)), before = new Set(deps.filter((d) => d.task_id === a.id).map((d) => d.depends_on));
    const forms = formsOf(a.title).map((f) => f.toUpperCase());
    const ok = (x: FTask) => !used.has(x.id) && x.link_kind !== "authority_file" && !x.for_app && FILING.test(x.title.trim());
    const cand = tasks.find((x) => after.has(x.id) && ok(x)) ?? tasks.find((x) => before.has(x.id) && ok(x) && forms.some((f) => x.title.toUpperCase().includes(f)));
    if (cand) { used.add(cand.id); out.push({ app: a, mode: "link", task: cand }); } else out.push({ app: a, mode: "create" });
  }
  return apps.map((a) => out.find((r) => r.app.id === a.id)!);
}
/** The dependencies once the filing task sits before its application: the filing task waits for what the application waited for,
 *  the application waits for the filing task; a link the other way round (the task waited for the application) is removed. */
export function filingDeps(appId: string, taskId: string, deps: FDep[]): { add: FDep[]; remove: FDep[] } {
  const remove = deps.filter((d) => d.task_id === taskId && d.depends_on === appId);
  const appDeps = deps.filter((d) => d.task_id === appId && d.depends_on !== taskId).map((d) => d.depends_on);
  const have = new Set(deps.filter((d) => d.task_id === taskId).map((d) => d.depends_on));
  const add: FDep[] = appDeps.filter((x) => !have.has(x) && x !== taskId).map((x) => ({ task_id: taskId, depends_on: x }));
  if (!deps.some((d) => d.task_id === appId && d.depends_on === taskId)) add.push({ task_id: appId, depends_on: taskId });
  return { add, remove };
}
/** The status a filing task suggests to its application, and the reverse: never applied by S.A.M., only offered as a button. */
export function filingHint(task: { status: string }, app: { status: string; sent_at?: string | null }, submitted: boolean): "mark_filed" | "not_needed" | null {
  if (app.status === "not_needed" && task.status !== "not_needed") return "not_needed";
  if (task.status === "done" && app.status !== "not_needed" && app.status !== "done" && !app.sent_at && !submitted) return "mark_filed";
  return null;
}

/* 16/12/2026 (Guillaume, 9HMAF) · a form is edited as a whole (post, authority, phase, preparation, what it waits for, authority
 * lead time) and its task « Prepare and file » follows it. */
/** The usual time an authority takes once the form is sent, in days (reference: 9H-ASJ; registration 6 weeks, CofA 11 weeks,
 *  aircraft added to the AOC 5 weeks). Proposed when a form is added; the field on the form is what counts. */
export function leadTimeFor(title: string): number | null {
  const t = title;
  if (/\bde-?registration\b|\bradiation\b/i.test(t)) return null;
  if (/\bSM 02\b|\bC ?of ?A\b|certificate of airworthiness/i.test(t)) return 77;
  if (/\bSM 01\b|\bregistration\b|\bimmatriculation\b/i.test(t)) return 42;
  if (/\bAOC\b|\bOps ?Specs?\b|operations specifications/i.test(t)) return 35;
  return null;
}
/** What the filing task waits for when its form changes: it loses what the form no longer waits for, gains what the form now
 *  waits for, and keeps what was added to it by hand. */
export function inheritWaits(oldWaits: string[], newWaits: string[], filingDepsNow: string[]): { add: string[]; remove: string[] } {
  const next = new Set(newWaits), have = new Set(filingDepsNow);
  return { add: [...next].filter((x) => !have.has(x)), remove: oldWaits.filter((x) => !next.has(x) && have.has(x)) };
}
/** The post of the filing task: the post of its form, unless it was given another one by hand. */
export function inheritPost(oldAppPost: string | null, newAppPost: string | null, filingPost: string | null): string | null {
  const n = (x: string | null) => (x ?? "").trim().toUpperCase();
  return !n(filingPost) || n(filingPost) === n(oldAppPost) ? newAppPost : filingPost;
}
/** Every task that waits, directly or not, for one of the given tasks: a form cannot wait for them (that would be a loop). */
export function downstreamOf(ids: string[], deps: FDep[]): Set<string> {
  const out = new Set<string>(); const walk = (id: string) => { for (const d of deps) if (d.depends_on === id && !out.has(d.task_id)) { out.add(d.task_id); walk(d.task_id); } };
  for (const id of ids) walk(id);
  return out;
}
