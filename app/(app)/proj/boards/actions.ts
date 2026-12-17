"use server";
import { syncReworkTask } from "@/lib/rework-pending";
import { isKind, outcomeOf, OUTCOME_TEXT } from "@/lib/task-kind";
import { answerDecision, brief, closeRisk, judgeAssumption, reopenRisk } from "@/lib/project-brief";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isCompliancePost } from "@/lib/compliance-posts";
import { downstreamOf, filingPlan, leadTimeFor, type FTask } from "@/lib/filing";
import { createFiling, followForm, linkFiling } from "@/lib/filing-server";
import { authorityOf } from "@/lib/app-plate";
import { ENT } from "@/lib/nav";
import { swapReg } from "@/lib/rex";
import { getSession, basePost, type Session } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import { addDays, fr, routeFor, syncTasks, today, type AuthorityFile, type FileType } from "@/lib/authority";
import { instantiate, loadProject, openFileForProjectTask, project as projectDates, upstream, type Phase, type Project, type ProjectTemplate, type Task, type TaskStatus, type TemplateTask } from "@/lib/projects";
import { openDraft } from "@/lib/revisions-server";
import { daysBetween, standbyProjectFiles } from "@/lib/authority";

type Db = ReturnType<typeof supabaseAdmin>;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => str(fd, k) || null;
const paths = (id?: string) => { revalidatePath("/proj/boards"); revalidatePath("/proj/rex"); revalidatePath("/proj/auth"); if (id) revalidatePath(`/proj/boards/${id}`); };

async function guard(id: string): Promise<{ s: Session; db: Db; p: Project; cmm: boolean; owner: boolean }> {
  const s = await getSession();
  if (!s) fail("Not signed in");
  const db = supabaseAdmin();
  const { data } = await db.from("projects").select("*").eq("id", id).maybeSingle();
  if (!data) fail("Project not found");
  const p = data as Project;
  if (!s.group && !s.entities.includes(p.entity)) fail("Out of scope");
  const cmm = isCmm(s);
  const owner = p.owner_person ? s.person?.id === p.owner_person : !!p.owner_role && s.roles.map(basePost).includes(basePost(p.owner_role));
  return { s, db, p, cmm, owner };
}
async function audit(db: Db, s: Session, p: Project, action: string, after: unknown) {
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "project", object_id: p.id, action, after });
}
/** A task may be worked by the project owner, Compliance, or the holder (or deputy) of the task's post. */
/** 14/12 · every change of status says who made it, by hand (logged by the database trigger, project_task_status_log). */
const byHand = (s: Session, reason?: string | null) => ({ status_by: s.person?.id ?? null, status_mode: "manual", status_reason: reason ? reason.slice(0, 300) : null });
function mayWork(s: Session, cmm: boolean, owner: boolean, t: Task): boolean {
  if (cmm || owner || isCompliancePost(s.roles.map(basePost))) return true; // 14/12 · the compliance may start any task
  if (t.owner_person) return s.person?.id === t.owner_person;
  return !!t.owner_role && s.roles.map(basePost).includes(basePost(t.owner_role));
}

/** New project: blank, or every phase and task of a template (dependencies kept). Any office role may open one. */
export async function createProject(formData: FormData) {
  const s = await getSession();
  if (!s || s.role === "user") fail("Not allowed");
  const entity = str(formData, "entity");
  if (!s.group && !s.entities.includes(entity)) fail("Out of scope");
  const db = supabaseAdmin();
  const code = opt(formData, "template_code");
  const { data: t } = code ? await db.from("project_templates").select("*").eq("code", code).maybeSingle() : { data: null };
  const tpl = (t as ProjectTemplate | null) ?? null;
  const pivot: Record<string, string> = {};
  for (const k of ["aircraft_type", "aircraft_reg", "np_post_code"]) { const v = opt(formData, `pivot_${k}`); if (v) pivot[k] = k === "aircraft_reg" || k === "np_post_code" ? v.toUpperCase() : v; }
  const title = str(formData, "title") || (tpl ? `${tpl.name}${pivot.aircraft_type ? ` — ${pivot.aircraft_type}` : ""}${pivot.aircraft_reg ? ` ${pivot.aircraft_reg}` : ""}${pivot.np_post_code ? ` — ${pivot.np_post_code}` : ""}` : "New project");
  const row = { entity, template_code: tpl?.code ?? null, title, description: opt(formData, "description") ?? tpl?.description ?? null, owner_role: opt(formData, "owner_role") ?? "CMM", owner_person: formData.get("owner_me") === "on" ? s.person?.id ?? null : null,
    pivot, started_at: opt(formData, "started_at") ?? today(), target_date: opt(formData, "target_date"), created_by: s.person?.id ?? null };
  const { data: created, error } = await db.from("projects").insert(row).select("*").single();
  if (error || !created) fail(error?.message ?? "Could not create the project");
  const p = created as Project;
  let n = 0;
  if (tpl) n = await instantiate(db, p.id, tpl, p.entity);
  else await db.from("project_phases").insert([{ project_id: p.id, ord: 1, key: "todo", label: "Tasks" }]);
  await audit(db, s, p, "project_created", { ...row, tasks: n });
  paths(p.id);
  redirect(`/proj/boards/${p.id}`);
}

export async function saveProject(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of ["title", "description", "owner_role", "target_date", "started_at", "lessons"]) if (formData.has(k)) patch[k] = opt(formData, k);
  if (formData.has("code")) { const c = str(formData, "code").toUpperCase().replace(/[^A-Z0-9-]/g, ""); if (c.length < 2) fail("A code of 2 to 16 letters or digits."); const { data: dup } = await db.from("projects").select("id").eq("code", c).neq("id", p.id).maybeSingle(); if (dup) fail(`Code ${c} is already used by another project.`); patch.code = c; }
  if (formData.has("status")) {
    const st = str(formData, "status");
    if (["open", "on_hold", "closed"].includes(st)) { patch.status = st; patch.closed_at = st === "closed" ? today() : null; }
  }
  const pivot = { ...(p.pivot ?? {}) };
  for (const k of ["aircraft_type", "aircraft_reg", "np_post_code"]) if (formData.has(`pivot_${k}`)) { const v = opt(formData, `pivot_${k}`); if (v) pivot[k] = v; else delete pivot[k]; }
  patch.pivot = pivot;
  await db.from("projects").update(patch).eq("id", p.id);
  await audit(db, s, p, "project_updated", patch);
  paths(p.id);
}

export async function addPhase(formData: FormData) {
  const { db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const label = str(formData, "label"); if (!label) return;
  const { count } = await db.from("project_phases").select("id", { count: "exact", head: true }).eq("project_id", p.id);
  await db.from("project_phases").insert({ project_id: p.id, ord: (count ?? 0) + 1, key: `p${Date.now().toString(36)}`, label });
  paths(p.id);
}

export async function addTask(formData: FormData) {
  const { db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const title = str(formData, "title"); if (!title) return;
  const { count } = await db.from("project_tasks").select("id", { count: "exact", head: true }).eq("project_id", p.id);
  const link = opt(formData, "link_kind");
  const row = { project_id: p.id, phase_id: opt(formData, "phase_id"), ord: (count ?? 0) + 1, key: `t${Date.now().toString(36)}`, title, owner_role: opt(formData, "owner_role")?.toUpperCase() ?? null, days: str(formData, "days") ? Number(str(formData, "days")) : null, due: opt(formData, "due"),
    link_kind: link && ["manual", "authority_file", "certificate", "moc"].includes(link) ? link : null, link_ref: opt(formData, "link_ref")?.toUpperCase() ?? null };
  const { data: created } = await db.from("project_tasks").insert(row).select("id").single();
  const deps = formData.getAll("depends_on").map(String).filter(Boolean);
  if (created && deps.length) await db.from("project_task_deps").insert(deps.map((d) => ({ task_id: (created as { id: string }).id, depends_on: d })));
  // 16/12 · a new application comes with its task « Prepare and file … » (one task per application)
  if (created && row.link_kind === "authority_file") { const { data: app } = await db.from("project_tasks").select("*").eq("id", (created as { id: string }).id).single(); const r = await createFiling(db, p, app as Task, null); if ("error" in r) fail(`The application is added, but not its filing task: ${r.error}`); }
  paths(p.id);
}

/* 16/12 (Guillaume, 9HMAF) · a form is added and edited as a whole: title, reference, post, authority, phase, preparation time,
 * what it waits for (tasks and forms) and the authority lead time. Its task « Prepare and file » comes with it and follows it
 * (lib/filing-server.ts › followForm). The dates are never typed: « to send » = the last task waited for + the preparation;
 * the decision = the day sent + the lead time; what waits for the form starts then. */
const days = (fd: FormData, k: string): number | null => { const v = str(fd, k); if (v === "") return null; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 730 ? n : fail("A number of days between 0 and 730."); };
/** The authority typed on the form: empty, or the same as what S.A.M. reads from the form, is not stored. */
function chosenAuthority(fd: FormData, p: Project, app: { title: string; detail?: string | null; link_ref?: string | null }, recorded: string | null): string | null {
  const a = (opt(fd, "authority") ?? "").toUpperCase().replace(/[^A-Z0-9 -]/g, "").slice(0, 24).trim();
  return !a || a === authorityOf({ ...app, authority: null }, recorded, ENT[p.entity]?.auth ?? null) ? null : a;
}
async function saveAuthority(db: Db, taskId: string, authority: string | null, was: string | null) {
  if (authority === was) return;
  const { error } = await db.from("project_tasks").update({ authority }).eq("id", taskId);
  if (error) fail(`Everything is saved except the authority: ${/authority/.test(error.message) ? "the migration 20261216220000_project_form_authority is not applied yet" : error.message}`);
}
async function waitsFrom(db: Db, p: Project, fd: FormData, exclude: string[]): Promise<string[]> {
  const ids = [...new Set(fd.getAll("depends_on").map(String).filter((d) => d && !exclude.includes(d)))];
  if (!ids.length) return [];
  const { data } = await db.from("project_tasks").select("id").eq("project_id", p.id).in("id", ids);
  return ((data ?? []) as { id: string }[]).map((x) => x.id);
}
export async function addForm(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const title = str(formData, "title"); if (!title) fail("A title, with the form number first: « SM 02: Application for the Issue of a C of A ».");
  const ref = opt(formData, "link_ref")?.toUpperCase() ?? null;
  const { data: ty } = ref ? await db.from("authority_file_types").select("default_owner_role,target_days").eq("code", ref).maybeSingle() : { data: null };
  const type = ty as { default_owner_role: string | null; target_days: number | null } | null;
  const lead = days(formData, "lead_days") ?? leadTimeFor(title) ?? type?.target_days ?? null;
  const prep = days(formData, "prep_days");
  const waits = await waitsFrom(db, p, formData, []);
  const { data: last } = await db.from("project_tasks").select("ord").eq("project_id", p.id).order("ord", { ascending: false }).limit(1);
  const row = { project_id: p.id, phase_id: opt(formData, "phase_id"), ord: (((last ?? []) as { ord: number }[])[0]?.ord ?? 0) + 1, key: `t${Date.now().toString(36)}`, title, owner_role: opt(formData, "owner_role")?.toUpperCase() ?? type?.default_owner_role ?? "CMM",
    days: lead, link_kind: "authority_file", link_ref: ref };
  const { data: created, error } = await db.from("project_tasks").insert(row).select("*").single();
  if (error || !created) fail(`The form could not be added: ${error?.message ?? "no row"}`);
  const app = created as Task;
  if (waits.length) { const ins = await db.from("project_task_deps").insert(waits.map((d) => ({ task_id: app.id, depends_on: d }))); if (ins.error) fail(`The form is added, but not what it waits for: ${ins.error.message}`); }
  const r = await createFiling(db, p, app, null, prep); // it takes the post and the « Waits for » of the form
  if ("error" in r) fail(`The form is added, but not its task « Prepare and file »: ${r.error}`);
  await audit(db, s, p, "form_added", { form: title, post: row.owner_role, waits: waits.length, prep_days: prep ?? 2, lead_days: lead });
  await saveAuthority(db, app.id, chosenAuthority(formData, p, app, null), null);
  paths(p.id);
}
export async function saveForm(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const L = await loadProject(db, p.id); if (!L) fail("Project not found");
  const before = L.tasks.find((t) => t.id === str(formData, "task_id") && t.link_kind === "authority_file"); if (!before) fail("Form not found");
  const filing = L.tasks.find((t) => t.for_app === before.id) ?? null;
  const own = [before.id, ...(filing ? [filing.id] : [])];
  const waits = await waitsFrom(db, p, formData, own);
  const loop = downstreamOf(own, L.deps); const bad = waits.filter((w) => loop.has(w)).map((w) => L.tasks.find((t) => t.id === w)?.title ?? w);
  if (bad.length) fail(`This form cannot wait for what waits for it: ${bad.slice(0, 3).join(", ")}`);
  const title = str(formData, "title") || before.title;
  const patch: Record<string, unknown> = { title, owner_role: opt(formData, "owner_role")?.toUpperCase() ?? null, updated_at: new Date().toISOString() };
  if (formData.has("phase_id")) patch.phase_id = opt(formData, "phase_id");
  if (formData.has("lead_days")) patch.days = days(formData, "lead_days");
  if (formData.has("link_ref") && !before.link_id) patch.link_ref = opt(formData, "link_ref")?.toUpperCase() ?? null; // a CAA file already opened keeps its type
  if (title.trim() !== before.title.trim()) patch.owner_edited = true; // kept by the next reworks of S.A.M.
  const up = await db.from("project_tasks").update(patch).eq("id", before.id); if (up.error) fail(`The form could not be saved: ${up.error.message}`);
  const { data: file } = before.link_id ? await db.from("authority_files").select("authority").eq("id", before.link_id).maybeSingle() : { data: null };
  const auth = chosenAuthority(formData, p, { ...before, ...patch } as Task, (file as { authority?: string | null } | null)?.authority ?? null);
  const after = { ...before, ...patch, authority: auth } as Task;
  // what the form waits for: the tasks and forms ticked, and its own task « Prepare and file »
  const oldWaits = L.deps.filter((d) => d.task_id === before.id && d.depends_on !== filing?.id).map((d) => d.depends_on);
  const del = await db.from("project_task_deps").delete().eq("task_id", before.id); if (del.error) fail(`The « Waits for » could not be saved: ${del.error.message}`);
  const rows = [...waits, ...(filing ? [filing.id] : [])].map((d) => ({ task_id: before.id, depends_on: d }));
  if (rows.length) { const ins = await db.from("project_task_deps").insert(rows); if (ins.error) fail(`The « Waits for » could not be saved: ${ins.error.message}`); }
  const prep = days(formData, "prep_days");
  if (filing) { const e = await followForm(db, p, before, after, filing, oldWaits, waits, prep); if (e) fail(`The form is saved, but its task « Prepare and file » did not follow: ${e}`); }
  else if (before.status !== "not_needed" && before.status !== "done") { const r = await createFiling(db, p, after, null, prep); if ("error" in r) fail(`The form is saved, but its task « Prepare and file » could not be created: ${r.error}`); }
  await audit(db, s, p, "form_updated", { form: title, post: patch.owner_role, waits: waits.length, prep_days: prep, lead_days: patch.days ?? before.days });
  await saveAuthority(db, before.id, auth, before.authority ?? null);
  paths(p.id);
}

/* 16/12 (Guillaume, T7-AVG) · the applications that have no filing task yet: S.A.M. lists them (create one, or link the task that
 * already does the work), the owner ticks and validates. Optionally the release task (« … first flight ») then waits for every
 * application. No status changes. */
export async function createFilingTasks(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const L = await loadProject(db, p.id); if (!L) fail("Project not found");
  const plan = filingPlan(L.tasks as FTask[], L.deps);
  const picked = new Set(formData.getAll("pick").map(String));
  const byId = new Map(L.tasks.map((t) => [t.id, t]));
  const done: string[] = []; const fails: string[] = [];
  for (const r of plan) {
    if (r.mode === "linked" || !picked.has(r.app.id)) continue;
    const app = byId.get(r.app.id)!;
    if (r.mode === "link") { const e = await linkFiling(db, p, app, byId.get(r.task!.id)!); if (e) fails.push(`${app.title}: ${e}`); else done.push(`${app.title} ↔ ${r.task!.title}`); continue; }
    // 16/12 (9HMAF) · no fixed date: the task ends when what the form waits for is done, plus its preparation
    const x = await createFiling(db, p, app, null);
    if ("error" in x) fails.push(`${app.title}: ${x.error}`); else done.push(app.title);
  }
  // the release task waits for every application (and so for their filing tasks), when asked
  const rel = opt(formData, "release");
  if (rel && byId.has(rel)) {
    const { data: dp } = await db.from("project_task_deps").select("task_id,depends_on").in("task_id", L.tasks.map((t) => t.id));
    const D = (dp ?? []) as { task_id: string; depends_on: string }[];
    const fresh = new Map(L.tasks.map((t) => [t.id, t]));
    const want = L.tasks.filter((t) => t.link_kind === "authority_file" && t.status !== "not_needed" && !D.some((d) => d.task_id === rel && d.depends_on === t.id) && !upstream(t.id, D, fresh).some((u) => u.id === rel)).map((t) => ({ task_id: rel, depends_on: t.id }));
    if (want.length) { const { error } = await db.from("project_task_deps").insert(want); if (error) fails.push(`release: ${error.message}`); }
  }
  await audit(db, s, p, "project_filing_tasks", { created_or_linked: done, release: rel ?? null });
  paths(p.id);
  if (fails.length) fail(`Partly done; not saved: ${fails.slice(0, 3).join(" | ")}`);
}
/** 16/12 · one form of a grouped application ticked (or unticked) on its filing task. */
export async function toggleFilingCheck(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task)) fail("Not allowed");
  const i = Number(formData.get("i")); const list = [...(task.checks ?? [])]; if (!list[i]) return;
  list[i] = { ...list[i], done: !list[i].done };
  const { error } = await db.from("project_tasks").update({ checks: list, updated_at: new Date().toISOString() }).eq("id", task.id); if (error) fail(`Not saved: ${error.message}`);
  paths(p.id);
}

/** Status, owner, dates, note, dependencies of one task. "Not needed" needs a reason (kept for the authority, as in Monday). */
export async function updateTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const taskId = str(formData, "task_id");
  const { data: t } = await db.from("project_tasks").select("*").eq("id", taskId).eq("project_id", p.id).maybeSingle();
  if (!t) return;
  const task = t as Task;
  if (!mayWork(s, cmm, owner, task)) fail("Not allowed");
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (formData.has("status")) {
    const st = str(formData, "status") as TaskStatus;
    if (["todo", "in_progress", "waiting", "blocked", "done", "not_needed"].includes(st)) {
      if (st === "done" && task.status !== "done") needOutcome(task);
      patch.status = st;
      if (st === "done") { patch.done_at = opt(formData, "done_at") ?? today(); patch.done_by = s.person?.id ?? null; }
      else if (task.status === "done") { patch.done_at = null; patch.done_by = null; }
      if (st === "in_progress" && !task.started_at) patch.started_at = today();
      if (st === "not_needed") { const why = opt(formData, "not_needed_reason"); if (!why) fail("Say why this task is not needed for this project."); patch.not_needed_reason = why; }
      else patch.not_needed_reason = null;
    }
  }
  if (patch.status) Object.assign(patch, byHand(s, (patch.not_needed_reason as string | null) ?? null));
  if (cmm || owner) {
    for (const k of ["title", "detail", "owner_role", "due", "days", "note", "link_ref", "phase_id", "link_title"]) if (formData.has(k)) patch[k] = k === "days" ? (str(formData, k) ? Number(str(formData, k)) : null) : k === "owner_role" || k === "link_ref" ? opt(formData, k)?.toUpperCase() ?? null : opt(formData, k);
    if (formData.has("kind")) { const k = opt(formData, "kind"); patch.kind = isKind(k) ? k : null; } // PRJ-06 · empty = read from the title
    // 14/12 · "none" (empty) removes the link: no object, no reference, nothing proposed to open any more
    if (formData.has("link_kind")) { const lk = opt(formData, "link_kind"); patch.link_kind = lk && ["manual", "authority_file", "certificate", "moc"].includes(lk) ? lk : null; if (!patch.link_kind) { patch.link_id = null; patch.link_ref = null; } }
    // 14/12 · another manual (or object) named: the link to the old one goes; a manual still to create keeps its title
    if ("link_ref" in patch && String(patch.link_ref ?? "").toUpperCase() !== String(task.link_ref ?? "").toUpperCase()) { patch.link_id = null; if (typeof patch.link_ref === "string") patch.link_ref = patch.link_ref.toUpperCase(); }
    if (patch.link_kind === null) patch.link_title = null;
    // 14/12 · a wording corrected by hand is kept by the next reworks of S.A.M.
    const was = (v: unknown) => String(v ?? "").trim();
    if ((["title", "detail", "link_kind", "link_ref"] as const).some((k) => k in patch && was(patch[k]) !== was(task[k]))) patch.owner_edited = true;
    if (formData.has("deps_edit")) {
      const deps = [...new Set(formData.getAll("depends_on").map(String).filter((d) => d && d !== taskId))];
      const { data: ok } = deps.length ? await db.from("project_tasks").select("id").eq("project_id", p.id).in("id", deps) : { data: [] };
      const keep = ((ok ?? []) as { id: string }[]).map((x) => x.id);
      const del = await db.from("project_task_deps").delete().eq("task_id", taskId);
      if (del.error) fail(`The "Depends on" could not be saved: ${del.error.message}`);
      if (keep.length) { const ins = await db.from("project_task_deps").insert(keep.map((d) => ({ task_id: taskId, depends_on: d }))); if (ins.error) fail(`The "Depends on" could not be saved: ${ins.error.message}`); }
    }
  } else if (formData.has("note")) patch.note = opt(formData, "note");
  // 14/12 · never fail silently: an error of the database is shown, not swallowed
  const up = await db.from("project_tasks").update(patch).eq("id", taskId);
  if (up.error) fail(`The task could not be saved: ${up.error.message}`);
  if (patch.status) await audit(db, s, p, `task_${patch.status}`, { task: task.title, reason: patch.not_needed_reason ?? null });
  // 17/12 (Guillaume, 9HMAF) · a form set as not needed takes its task « Prepare and file » with it, with the same reason
  if (patch.status === "not_needed" && task.link_kind === "authority_file") {
    const fil = await db.from("project_tasks").update({ status: "not_needed", not_needed_reason: patch.not_needed_reason, ...byHand(s, (patch.not_needed_reason as string | null) ?? null) }).eq("project_id", p.id).eq("for_app", taskId).neq("status", "done");
    if (fil.error) fail(`The form is set as not needed, but not its task « Prepare and file »: ${fil.error.message}`);
  }
  paths(p.id);
}

export async function deleteTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const taskId = str(formData, "task_id");
  const { data: t } = await db.from("project_tasks").select("title,link_id").eq("id", taskId).eq("project_id", p.id).maybeSingle();
  if (!t) return;
  await db.from("project_tasks").delete().eq("id", taskId);
  await audit(db, s, p, "task_deleted", t);
  paths(p.id);
}

/** Opens now the CAA application a task calls for (S.A.M. does it by itself once the task's dependencies are done). */
export async function openFileForTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task)) return;
  const f = await openFileForProjectTask(db, { personId: s.person?.id ?? null, name: s.name }, p, task, "Opened from the project");
  if (!f) fail(`Could not open a CAA application of type ${task.link_ref}`);
  await audit(db, s, p, "task_file_opened", { task: task.title, file: f.id });
  paths(p.id); revalidatePath(`/proj/auth/${f.id}`);
  redirect(`/proj/auth/${f.id}`);
}
/** Opens now the draft of the manual a task calls for. */
export async function startDraftForTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task) || task.link_kind !== "manual" || !task.link_ref) return;
  const { data: m } = await db.from("manuals").select("id").eq("entity", p.entity).eq("code", task.link_ref).maybeSingle();
  // 14/12 · a manual still to create: its creation page, with the code and title of the task
  if (!m) redirect(`/docs/new?entity=${p.entity}&code=${encodeURIComponent(task.link_ref)}${task.link_title ? `&title=${encodeURIComponent(task.link_title)}` : ""}`);
  const d = await openDraft(db, (m as { id: string }).id, { personId: s.person?.id ?? null, name: s.name }, `Project: ${p.title}`);
  if (!d) fail("No revision to start from");
  // the person who presses the button starts the task (the only way a draft is opened for a task)
  const up = await db.from("project_tasks").update({ link_id: d.id, status: task.status === "todo" ? "in_progress" : task.status, started_at: task.started_at ?? today(), updated_at: new Date().toISOString(), ...byHand(s, `Draft ${task.link_ref} Rev ${d.rev} started from the task`) }).eq("id", task.id);
  if (up.error) fail(`The task could not be saved: ${up.error.message}`);
  paths(p.id); revalidatePath(`/docs/manual/${(m as { id: string }).id}`); revalidatePath("/docs/drafts");
  redirect(`/docs/editor/${d.id}`);
}

/** Binds a task to a CAA application that already exists (opened from the editor or by hand). */
export async function bindFileToTask(formData: FormData) {
  const { db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const taskId = str(formData, "task_id"); const fileId = str(formData, "file_id");
  const { data: f } = await db.from("authority_files").select("id,entity,stage").eq("id", fileId).maybeSingle();
  if (!f || (f as { entity: string }).entity !== p.entity) return;
  const done = ["approved", "published", "closed"].includes((f as { stage: string }).stage);
  void done; // 14/12 · binding links only: the status stays with the owner of the task
  await db.from("project_tasks").update({ link_kind: "authority_file", link_id: fileId, updated_at: new Date().toISOString() }).eq("id", taskId).eq("project_id", p.id);
  await db.from("authority_files").update({ project_id: p.id }).eq("id", fileId).is("project_id", null);
  paths(p.id);
}

const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 32);
/**
 * Lessons learned → template: the project's phases and tasks, as they really ran, become the template (update the one it came
 * from, or a new one). Durations: the real duration of done tasks when known, else the planned days. "Not needed" tasks are kept
 * (another project may need them). Compliance only.
 */
export async function pushToTemplate(formData: FormData) {
  const { s, db, p, cmm } = await guard(str(formData, "id"));
  if (!cmm) fail("Compliance only");
  const mode = str(formData, "mode");
  const code = (mode === "new" ? str(formData, "code") : p.template_code ?? "").toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!code) fail(mode === "new" ? "A code is required for the new template" : "This project was not opened from a template: save it as a new one.");
  const [{ data: phData }, { data: tData }] = await Promise.all([db.from("project_phases").select("*").eq("project_id", p.id).order("ord"), db.from("project_tasks").select("*").eq("project_id", p.id).order("ord")]);
  const phases = (phData ?? []) as Phase[]; const tasks = (tData ?? []) as Task[];
  const { data: dData } = tasks.length ? await db.from("project_task_deps").select("*").in("task_id", tasks.map((t) => t.id)) : { data: [] };
  const deps = (dData ?? []) as { task_id: string; depends_on: string }[];
  const phaseKey = new Map(phases.map((ph) => [ph.id, ph.key || slug(ph.label)]));
  const used = new Set<string>(); const keyOf = new Map<string, string>();
  for (const t of tasks) { let k = t.key || slug(t.title) || "t"; while (used.has(k)) k += "_"; used.add(k); keyOf.set(t.id, k); }
  const { data: prevTpl } = await db.from("project_templates").select("tasks").eq("code", code).maybeSingle(); const prevTasks = ((prevTpl as { tasks?: TemplateTask[] } | null)?.tasks ?? []);
  const tplTasks: TemplateTask[] = tasks.map((t) => {
    const real = t.status === "done" && t.started_at && t.done_at ? daysBetween(t.started_at, t.done_at) : null;
    const x: TemplateTask = { key: keyOf.get(t.id)!, phase: phaseKey.get(t.phase_id ?? "") ?? phaseKey.get(phases[0]?.id ?? "") ?? "tasks", title: t.title, owner_role: t.owner_role, days: real && real > 0 ? real : t.days ?? null, deps: deps.filter((d) => d.task_id === t.id).map((d) => keyOf.get(d.depends_on)!).filter(Boolean) };
    if (t.link_kind) x.link_kind = t.link_kind; if (t.link_ref) x.link_ref = t.link_ref; if (t.detail) x.detail = t.detail; if (t.source) x.source = t.source;
    const was = prevTasks.find((y) => y.key === x.key); if (was?.entities?.length) x.entities = was.entities; // 16/12 · the AOCs a task is for are kept
    return x;
  });
  const { data: before } = await db.from("project_templates").select("*").eq("code", code).maybeSingle();
  const prev = (before as ProjectTemplate | null) ?? null;
  const row = { code, name: mode === "new" ? str(formData, "name") || code : prev?.name ?? code, description: prev?.description ?? p.description ?? null, entities: prev?.entities ?? [p.entity], phases: phases.map((ph) => ({ key: phaseKey.get(ph.id)!, label: ph.label })), tasks: tplTasks, pivots: prev?.pivots ?? Object.keys(p.pivot ?? {}), active: true, ord: prev?.ord ?? 99 };
  const { error } = prev ? await db.from("project_templates").update(row).eq("code", code) : await db.from("project_templates").insert(row);
  if (error) fail(error.message);
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "project_template", object_id: code, action: prev ? "template_updated_from_project" : "template_created_from_project", before: prev, after: { ...row, project: p.id } });
  await audit(db, s, p, "lessons_to_template", { code, tasks: tplTasks.length });
  revalidatePath("/ref/ptpl"); revalidatePath("/proj/boards/new"); paths(p.id);
  redirect(`/ref/ptpl?edit=${code}#${code}`);
}

async function taskOf(db: Db, p: Project, taskId: string): Promise<Task | null> {
  const { data } = await db.from("project_tasks").select("*").eq("id", taskId).eq("project_id", p.id).maybeSingle();
  return (data as Task | null) ?? null;
}
/** The tick: done ↔ back to in progress. */
export async function tickTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task)) return;
  const done = task.status !== "done";
  if (done) needOutcome(task);
  await db.from("project_tasks").update(done ? { status: "done", done_at: today(), done_by: s.person?.id ?? null, started_at: task.started_at ?? today(), updated_at: new Date().toISOString(), ...byHand(s) } : { status: "in_progress", done_at: null, done_by: null, updated_at: new Date().toISOString(), ...byHand(s) }).eq("id", task.id);
  await audit(db, s, p, done ? "task_done" : "task_reopened", { task: task.title });
  paths(p.id); revalidatePath("/home/tasks");
}
/** 11/12 (Guillaume) · the one control of a task line: To do, In progress, Done (one action per button, see judgeAssumption*). */
async function setTaskState(formData: FormData, st: "todo" | "in_progress" | "done") {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task) || task.status === "not_needed" || task.status === st) return;
  if (st === "done") needOutcome(task);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = st === "done" ? { status: "done", done_at: today(), done_by: s.person?.id ?? null, started_at: task.started_at ?? today(), updated_at: now }
    : st === "in_progress" ? { status: "in_progress", done_at: null, done_by: null, started_at: task.started_at ?? today(), updated_at: now }
    : { status: "todo", done_at: null, done_by: null, updated_at: now };
  Object.assign(patch, byHand(s));
  const up = await db.from("project_tasks").update(patch).eq("id", task.id); if (up.error) fail(`The task could not be saved: ${up.error.message}`);
  await audit(db, s, p, st === "done" ? "task_done" : task.status === "done" ? "task_reopened" : `task_${st}`, { task: task.title, from: task.status });
  paths(p.id); revalidatePath("/home/tasks");
}
/** 16/12 (Guillaume, 9HMAF) · a decision or a question cannot be closed empty: its outcome is what the project needs. */
function needOutcome(task: Task) { const o = outcomeOf(task); if (o && !(task.answer ?? "").trim()) fail(OUTCOME_TEXT[o].missing); }
/** 12/12 (Guillaume) · an "Ask" task is done with the answer received; the owner is sent to the proposal of S.A.M. (nothing applied).
 *  16/12 · the same for a decision and for a task worded as a question; and for one already done without its outcome (the date it
 *  was done is kept). The post that answers is not always the owner: the owner then gets the line « rework the plan » in the Inbox. */
export async function setAskDone(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task) || task.status === "not_needed") return;
  const o = outcomeOf(task) ?? "answer";
  const answer = str(formData, "answer").slice(0, 1500); if (answer.length < 3) fail(OUTCOME_TEXT[o].missing);
  const now = new Date().toISOString(); const was = task.status === "done";
  const up = await db.from("project_tasks").update({ status: "done", done_at: was ? task.done_at ?? today() : today(), done_by: was ? task.done_by ?? s.person?.id ?? null : s.person?.id ?? null, started_at: task.started_at ?? today(), answer, answered_at: now, updated_at: now, ...byHand(s, o === "decision" ? "Done with the decision taken" : "Done with the answer") }).eq("id", task.id);
  if (up.error) fail(`The task could not be saved: ${up.error.message}`);
  await audit(db, s, p, "task_answered", { task: task.title, answer, outcome: o });
  await syncReworkTask(db, p);
  paths(p.id); revalidatePath("/home/tasks");
  redirect(cmm || owner ? `/proj/boards/${p.id}?answer=${task.id}#rework` : `/proj/boards/${p.id}`);
}
/** 12/12 · an application sent outside S.A.M. (the owner's Claude, e-mail or portal): recorded as sent on the owner's word only. */
export async function markAppSent(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || task.link_kind !== "authority_file" || task.status === "not_needed") return;
  if (!s.superadmin && !cmm && !owner && !mayWork(s, cmm, owner, task)) fail("Not allowed"); // 16/12 · its post marks it filed (« Mark application as Filed? »)
  const at = opt(formData, "sent_at") ?? today();
  await db.from("project_tasks").update({ sent_at: at, status: task.status === "todo" ? "in_progress" : task.status, started_at: task.started_at ?? at, updated_at: new Date().toISOString(), ...byHand(s, "Application sent (« I sent it »)") }).eq("id", task.id);
  await audit(db, s, p, "application_sent", { task: task.title, sent_at: at });
  paths(p.id);
}
export async function setTaskTodo(formData: FormData) { return setTaskState(formData, "todo"); }
export async function setTaskInProgress(formData: FormData) { return setTaskState(formData, "in_progress"); }
export async function setTaskDone(formData: FormData) { return setTaskState(formData, "done"); }
/** Start by hand. A task never starts by itself (14/12). */
export async function startTask(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task) || task.status !== "todo") return;
  await db.from("project_tasks").update({ status: "in_progress", started_at: task.started_at ?? today(), updated_at: new Date().toISOString(), ...byHand(s) }).eq("id", task.id);
  paths(p.id); revalidatePath("/home/tasks");
}

/* 14/12 (Guillaume, T7-AVG) · a draft opened by mistake on a task: detached (it stays in Documents, never bound again to the task)
 * or cancelled (the draft is removed, as « Abandon the draft » in the editor). Either way the task goes back to To do. */
async function draftOfTask(formData: FormData) {
  const g = await guard(str(formData, "id")); const { s, db, p, cmm, owner } = g;
  if (!cmm && !owner && !isCompliancePost(s.roles.map(basePost))) fail("Not allowed");
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !task.link_id) fail("This task has no linked object any more: reload the page.");
  return { ...g, task };
}
const backToDo = (s: Session, task: Task, why: string) => (task.status === "in_progress" ? { status: "todo", started_at: null, ...byHand(s, why) } : {});
export async function detachTaskLink(formData: FormData) {
  const { s, db, p, task } = await draftOfTask(formData);
  const up = await db.from("project_tasks").update({ link_id: null, unlinked_ids: [...new Set([...(task.unlinked_ids ?? []), task.link_id!])], updated_at: new Date().toISOString(), ...backToDo(s, task, "Linked object detached from the task (opened by mistake)") }).eq("id", task.id);
  if (up.error) fail(`Not detached: ${up.error.message}`);
  await audit(db, s, p, "task_link_detached", { task: task.title, kind: task.link_kind, object: task.link_id });
  paths(p.id); revalidatePath("/docs/drafts");
}
export async function cancelTaskDraft(formData: FormData) {
  const { s, db, p, task } = await draftOfTask(formData);
  if (task.link_kind !== "manual") fail("Only the draft of a manual can be cancelled here.");
  const { data: r } = await db.from("revisions").select("id,manual_id,rev,step").eq("id", task.link_id!).maybeSingle();
  const rev = r as { id: string; manual_id: string; rev: string; step: string } | null;
  if (!rev) fail("The draft no longer exists: reload the page.");
  if (rev.step !== "draft") fail("This revision is already in its approval circuit: it cannot be cancelled, only detached.");
  const [{ count: others }, { count: files }, { count: based }] = await Promise.all([
    db.from("revisions").select("id", { count: "exact", head: true }).eq("manual_id", rev.manual_id).neq("id", rev.id),
    db.from("authority_files").select("id", { count: "exact", head: true }).eq("revision_id", rev.id),
    db.from("revisions").select("id", { count: "exact", head: true }).eq("based_on", rev.id),
  ]);
  if (!others) fail("This is the first issue of the manual: it cannot be cancelled, only detached.");
  if (files) fail("A CAA application is attached to this draft: detach it instead.");
  if (based) fail("Another draft is based on this one: detach it instead.");
  const up = await db.from("project_tasks").update({ link_id: null, updated_at: new Date().toISOString(), ...backToDo(s, task, `Draft Rev ${rev.rev} cancelled from the task (opened by mistake)`) }).eq("id", task.id);
  if (up.error) fail(`Not cancelled: ${up.error.message}`);
  const del = await db.from("revisions").delete().eq("id", rev.id);
  if (del.error) fail(`The draft could not be removed (${del.error.message.slice(0, 160)}): it is detached from the task instead.`);
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "revision", object_id: rev.id, action: "revision_abandoned", after: { rev: rev.rev, from: `project task ${task.title}`, by: s.name } });
  await audit(db, s, p, "task_draft_cancelled", { task: task.title, rev: rev.rev });
  paths(p.id); revalidatePath(`/docs/manual/${rev.manual_id}`); revalidatePath("/docs/drafts"); revalidatePath("/docs/lib");
}
/** A document produced outside S.A.M. (contract, PPI report, form, evidence) attached to the task; its status does not change. */
export async function uploadTaskFile(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  const task = await taskOf(db, p, str(formData, "task_id")); if (!task || !mayWork(s, cmm, owner, task)) fail("Not allowed");
  const file = formData.get("file"); const name = str(formData, "name");
  if (file instanceof File && file.size > 0) {
    if (file.size > 25 * 1024 * 1024) fail("File larger than 25 MB: keep it on the server and record its name here.");
    const safe = file.name.replace(/[^\w.\-() ]+/g, "_");
    const key = `${p.entity}/projects/${p.id}/${task.id}/${safe}`;
    const { error } = await db.storage.from("evidence").upload(key, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "application/octet-stream", upsert: true });
    if (error) fail(error.message);
    await db.from("project_task_files").insert({ task_id: task.id, project_id: p.id, name: safe, path: `evidence/${key}`, size: file.size, uploaded_by: s.person?.id ?? null });
  } else if (name) {
    await db.from("project_task_files").insert({ task_id: task.id, project_id: p.id, name, path: null, size: null, uploaded_by: s.person?.id ?? null });
  } else return;
  // 14/12 · attaching a document no longer starts the task: only its owner does
  await audit(db, s, p, "task_file_added", { task: task.title, name: name || (file as File).name });
  paths(p.id);
}
export async function removeTaskFile(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const { data } = await db.from("project_task_files").select("*").eq("id", str(formData, "file_id")).eq("project_id", p.id).maybeSingle();
  if (!data) return;
  const f = data as { id: string; name: string; path: string | null };
  if (f.path?.startsWith("evidence/")) await db.storage.from("evidence").remove([f.path.slice(9)]);
  await db.from("project_task_files").delete().eq("id", f.id);
  await audit(db, s, p, "task_file_removed", { name: f.name });
  paths(p.id);
}

/** The owner answers a decision of the plan, or gives a verdict on one of its assumptions, once the project exists. It is a record,
 *  kept in the summary and in the audit log: no task is changed by it, the owner adapts the tasks. */
export async function answerDecisionLine(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const i = Number(formData.get("i")); const answer = String(formData.get("answer") ?? "");
  const next = answerDecision(p.description ?? "", i, answer); if (next === null) fail("This decision is no longer in the summary: reload the page.");
  await db.from("projects").update({ description: next, updated_at: new Date().toISOString() }).eq("id", p.id);
  await audit(db, s, p, answer.trim() ? "project_decision_answered" : "project_decision_reopened", { line: i, decision: brief(p.description ?? "").decisions[i], answer: answer.trim().slice(0, 300) });
  await syncReworkTask(db, p);
  paths(p.id);
  redirect(`/proj/boards/${p.id}#decisions`); // 11/12 · the page is drawn again at once with the answer
}
/** 14/12 (Guillaume, T7-AVG) · a risk that no longer applies is closed with its reason (it stays in the record, in « Closed »). */
export async function closeRiskLine(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const i = Number(formData.get("i")); const why = String(formData.get("why") ?? "").trim();
  if (!why) fail("Say why this risk no longer applies.");
  const next = closeRisk(p.description ?? "", i, `${why} (${fr(today())})`); if (next === null) fail("This risk is no longer in the summary: reload the page.");
  const up = await db.from("projects").update({ description: next, updated_at: new Date().toISOString() }).eq("id", p.id); if (up.error) fail(`Not saved: ${up.error.message}`);
  await audit(db, s, p, "project_risk_closed", { line: i, risk: brief(p.description ?? "").risks[i], why: why.slice(0, 300) });
  paths(p.id);
  redirect(`/proj/boards/${p.id}#decisions`);
}
export async function reopenRiskLine(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const i = Number(formData.get("i"));
  const next = reopenRisk(p.description ?? "", i); if (next === null) fail("This risk is no longer in the summary: reload the page.");
  const up = await db.from("projects").update({ description: next, updated_at: new Date().toISOString() }).eq("id", p.id); if (up.error) fail(`Not saved: ${up.error.message}`);
  await audit(db, s, p, "project_risk_reopened", { line: i, risk: brief(p.description ?? "").risks[i] });
  paths(p.id);
  redirect(`/proj/boards/${p.id}#decisions`);
}
async function judgeAssumptionLine(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Not allowed");
  const i = Number(formData.get("i")); const v = String(formData.get("v") ?? ""); /* set by the wrapper of the button pressed */ const text = String(formData.get("text") ?? "");
  if (!["ok", "no", "change"].includes(v)) fail("True, not true or to change.");
  const next = judgeAssumption(p.description ?? "", i, v, text); if (next === null) fail("This assumption is no longer in the summary: reload the page.");
  await db.from("projects").update({ description: next, updated_at: new Date().toISOString() }).eq("id", p.id);
  await audit(db, s, p, "project_assumption_judged", { line: i, assumption: brief(p.description ?? "").assumptions[i], verdict: v, text: text.trim().slice(0, 300) });
  await syncReworkTask(db, p);
  paths(p.id);
  redirect(`/proj/boards/${p.id}#decisions`);
}
/** 11/12 (Guillaume) · one action per button: the name/value of the button pressed was lost on the way, so the verdict is the action. */
const withVerdict = (fd: FormData, v: string) => { fd.set("v", v); return judgeAssumptionLine(fd); };
export async function judgeAssumptionTrue(formData: FormData) { return withVerdict(formData, "ok"); }
export async function judgeAssumptionNotTrue(formData: FormData) { return withVerdict(formData, "no"); }
export async function judgeAssumptionToChange(formData: FormData) { return withVerdict(formData, "change"); }

/* 16/12 (Guillaume) · « New project from this one »: the same structure for a close case (another aircraft, the same authorities):
 * phases, tasks, posts, durations, dependencies, forms and their filing tasks, the order of the authorities. Everything starts To do:
 * no dates, answers, notes, documents, exchanges nor history. The registration is replaced in the titles. */
export async function duplicateProject(formData: FormData) {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Only the owner of the project or the CMM can do this.");
  const title = str(formData, "title"); if (!title) fail("Give the title of the new project.");
  const reg = opt(formData, "reg")?.toUpperCase() ?? null; const oldReg = (p.pivot ?? {}).aircraft_reg ?? null;
  const L = await loadProject(db, p.id); if (!L) fail("Project not found");
  const pivot = { ...(p.pivot ?? {}), ...(reg ? { aircraft_reg: reg } : {}) };
  const { data: created, error } = await db.from("projects").insert({ entity: p.entity, template_code: p.template_code, title, description: `New project from « ${p.title} » (${fr(today())}).`, owner_role: p.owner_role, owner_person: p.owner_person,
    pivot, started_at: opt(formData, "started_at") ?? today(), target_date: opt(formData, "target_date"), created_by: s.person?.id ?? null, authority_order: p.authority_order ?? [] }).select("*").single();
  if (error || !created) fail(error?.message ?? "Could not create the project");
  const np = created as Project; const ph = new Map<string, string>();
  for (const x of L.phases) { const { data } = await db.from("project_phases").insert({ project_id: np.id, ord: x.ord, key: x.key, label: x.label }).select("id").single(); if (data) ph.set(x.id, (data as { id: string }).id); }
  const swap = (x: string | null) => (x ? swapReg(x, oldReg, reg) : x);
  const ids = new Map<string, string>();
  const keep = L.tasks.filter((t) => t.status !== "not_needed"); // what was not needed here is not carried over
  for (const t of [...keep].sort((a, b) => Number(!!a.for_app) - Number(!!b.for_app) || a.ord - b.ord)) {
    const { data, error: e } = await db.from("project_tasks").insert({ project_id: np.id, phase_id: t.phase_id ? ph.get(t.phase_id) ?? null : null, ord: t.ord, key: t.key, title: swap(t.title), detail: swap(t.detail), source: t.source,
      owner_role: t.owner_role, days: t.days, link_kind: t.link_kind, link_ref: t.link_ref, link_title: t.link_title ?? null, kind: t.kind ?? null, theme: t.theme ?? null,
      for_app: t.for_app ? ids.get(t.for_app) ?? null : null, checks: (t.checks ?? []).map((c) => ({ label: c.label, done: false })) }).select("id").single();
    if (e || !data) fail(`The task « ${t.title} » could not be copied: ${e?.message ?? "no answer"}`);
    ids.set(t.id, (data as { id: string }).id);
  }
  const deps = L.deps.filter((x) => ids.has(x.task_id) && ids.has(x.depends_on)).map((x) => ({ task_id: ids.get(x.task_id)!, depends_on: ids.get(x.depends_on)! }));
  if (deps.length) { const { error: e } = await db.from("project_task_deps").insert(deps); if (e) fail(`Dependencies not copied: ${e.message}`); }
  await audit(db, s, np, "project_created_from_project", { from: p.id, from_title: p.title, tasks: ids.size, reg });
  await audit(db, s, p, "project_duplicated", { to: np.id, title });
  paths(np.id);
  redirect(`/proj/boards/${np.id}`);
}
/** 16/12 (Guillaume) · from the head of the project: put it on hold, resume it, close it, open it again. Owner or CMM; in the audit log. */
async function setProjectStatus(formData: FormData, to: "open" | "on_hold" | "closed") {
  const { s, db, p, cmm, owner } = await guard(str(formData, "id"));
  if (!cmm && !owner) fail("Only the owner of the project or the CMM can do this.");
  if (p.status === "cancelled") fail("This project is cancelled.");
  if (p.status === to) return;
  const reason = opt(formData, "reason");
  const { error } = await db.from("projects").update({ status: to, closed_at: to === "closed" ? today() : null, updated_at: new Date().toISOString() }).eq("id", p.id);
  if (error) fail(`Not saved: ${error.message}`);
  await audit(db, s, p, to === "on_hold" ? "project_on_hold" : to === "closed" ? "project_closed" : p.status === "closed" ? "project_reopened" : "project_resumed", { from: p.status, reason });
  paths(p.id); revalidatePath("/home/tasks");
  if (to === "closed") redirect(`/proj/boards/${p.id}#lessons`); // 16/12 · S.A.M. has drafted the lessons learned: to read and validate
}
export async function holdProject(formData: FormData) { return setProjectStatus(formData, "on_hold"); }
export async function resumeProject(formData: FormData) { return setProjectStatus(formData, "open"); }
export async function closeProject(formData: FormData) { return setProjectStatus(formData, "closed"); }
/** Super admin only: cancel a project (kept, greyed, with its history) or delete it for good (tasks, dependencies, attached documents). */
export async function cancelProject(formData: FormData) {
  const { s, db, p } = await guard(str(formData, "id"));
  if (!s.roles.includes("SUPERADMIN")) fail("Super admin only");
  const reason = opt(formData, "reason");
  await db.from("projects").update({ status: "cancelled", closed_at: today(), lessons: reason ? `Cancelled: ${reason}${p.lessons ? `\n${p.lessons}` : ""}` : p.lessons, updated_at: new Date().toISOString() }).eq("id", p.id);
  await db.from("tasks").update({ status: "superseded" }).eq("status", "open").in("ref_id", [p.id]);
  const standby = await standbyProjectFiles(db, p.id, { name: s.name, personId: s.person?.id ?? null }, `project cancelled${reason ? `: ${reason}` : ""}`); // FB-030
  await audit(db, s, p, "project_cancelled", { reason, files_standby: standby });
  paths(p.id);
}
export async function deleteProject(formData: FormData) {
  const { s, db, p } = await guard(str(formData, "id"));
  if (!s.roles.includes("SUPERADMIN")) fail("Super admin only");
  if (formData.get("confirm") !== "on") fail("Tick the confirmation to delete");
  const { data: fs } = await db.from("project_task_files").select("path").eq("project_id", p.id);
  const keys = ((fs ?? []) as { path: string | null }[]).map((f) => f.path).filter((x): x is string => !!x && x.startsWith("evidence/")).map((x) => x.slice(9));
  if (keys.length) await db.storage.from("evidence").remove(keys);
  const standby = await standbyProjectFiles(db, p.id, { name: s.name, personId: s.person?.id ?? null }, `project “${p.title}” deleted`); // FB-030
  await db.from("authority_files").update({ project_id: null }).eq("project_id", p.id);
  await audit(db, s, p, "project_deleted", { title: p.title, template: p.template_code, files: keys.length, files_standby: standby });
  await db.from("projects").delete().eq("id", p.id);   // phases, tasks, dependencies and attachments follow (on delete cascade)
  paths();
  redirect("/proj/boards");
}
