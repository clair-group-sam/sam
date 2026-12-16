/* 16/12/2026 (Guillaume, T7-AVG) · writes the filing task of an application (see lib/filing.ts): created, or an existing task linked.
 * No status is changed here: a task created for an application not needed is created « Not needed », as its application. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Project, Task } from "@/lib/projects";
import { ENT } from "@/lib/nav";
import { authorityOf } from "@/lib/app-plate";
import { filingDeps, filingTitle, formsOf, type FDep } from "@/lib/filing";

async function depsOfProject(db: SupabaseClient, ids: string[]): Promise<FDep[]> {
  if (!ids.length) return [];
  const { data } = await db.from("project_task_deps").select("task_id,depends_on").in("task_id", ids);
  return (data ?? []) as FDep[];
}
async function rewire(db: SupabaseClient, appId: string, taskId: string, deps: FDep[]): Promise<string | null> {
  const { add, remove } = filingDeps(appId, taskId, deps);
  for (const r of remove) { const { error } = await db.from("project_task_deps").delete().eq("task_id", r.task_id).eq("depends_on", r.depends_on); if (error) return error.message; }
  if (add.length) { const { error } = await db.from("project_task_deps").insert(add); if (error) return error.message; }
  return null;
}
/** The pieces to attach, as the type of application lists them. */
export async function piecesOf(db: SupabaseClient, typeCode: string | null): Promise<string[]> {
  if (!typeCode) return [];
  const { data } = await db.from("authority_file_types").select("checklist").eq("code", typeCode).maybeSingle();
  return (((data as { checklist?: { label: string }[] } | null)?.checklist) ?? []).map((c) => c.label).filter(Boolean);
}
export async function createFiling(db: SupabaseClient, p: Project, app: Task, due: string | null): Promise<{ id: string } | { error: string }> {
  const all = await db.from("project_tasks").select("id,ord").eq("project_id", p.id);
  const ids = ((all.data ?? []) as { id: string; ord: number }[]); const ord = ids.reduce((m, x) => Math.max(m, x.ord), 0) + 1;
  const authority = authorityOf(app, null, ENT[p.entity]?.auth ?? null);
  const pieces = await piecesOf(db, app.link_ref);
  const forms = formsOf(app.title, app.link_ref ?? "");
  const detail = [pieces.length ? `To attach: ${pieces.join("; ")}.` : "", app.detail ?? ""].filter(Boolean).join(" ").slice(0, 1500) || null;
  const off = app.status === "not_needed";
  const { data, error } = await db.from("project_tasks").insert({ project_id: p.id, phase_id: app.phase_id, ord, key: `file_${(app.key ?? app.id.slice(0, 8)).slice(0, 34)}`, title: filingTitle(app, authority),
    detail, owner_role: app.owner_role, owner_person: app.owner_person, days: 2, due, kind: "application", for_app: app.id,
    checks: forms.length > 1 ? forms.map((f) => ({ label: f, done: false })) : [],
    ...(off ? { status: "not_needed", not_needed_reason: `Its application is not needed${app.not_needed_reason ? `: ${app.not_needed_reason}` : ""}` } : {}) }).select("id").single();
  if (error || !data) return { error: error?.message ?? "not created" };
  const id = (data as { id: string }).id;
  const e = await rewire(db, app.id, id, await depsOfProject(db, ids.map((x) => x.id).concat(id)));
  return e ? { error: e } : { id };
}
export async function linkFiling(db: SupabaseClient, p: Project, app: Task, task: Task): Promise<string | null> {
  const forms = formsOf(app.title, app.link_ref ?? "");
  const { error } = await db.from("project_tasks").update({ for_app: app.id, ...(forms.length > 1 && !(task.checks ?? []).length ? { checks: forms.map((f) => ({ label: f, done: false })) } : {}) }).eq("id", task.id).eq("project_id", p.id);
  if (error) return error.message;
  const { data } = await db.from("project_tasks").select("id").eq("project_id", p.id);
  return rewire(db, app.id, task.id, await depsOfProject(db, ((data ?? []) as { id: string }[]).map((x) => x.id)));
}
