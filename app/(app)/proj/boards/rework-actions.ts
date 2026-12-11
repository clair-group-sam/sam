"use server";
import { revalidatePath } from "next/cache";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import { fr, today } from "@/lib/authority";
import type { Project } from "@/lib/projects";
import { sanitizePlan, type Plan } from "@/lib/project-plan";
import { isKind } from "@/lib/task-kind";
import { syncReworkTask } from "@/lib/rework-pending";
import type { Judged, Settled } from "@/lib/project-brief";
import { briefAfter, currentPlan, diff, ownerFeedback, reworkPlan, type Rework } from "@/lib/project-rework";

/* PRJ-04 · rework of an existing project with the owner's answers: the proposal, then what the owner ticked. */
async function guard(id: string) {
  const s = await getSession(); if (!s) return null;
  const db = supabaseAdmin();
  const { data } = await db.from("projects").select("*").eq("id", id).maybeSingle(); if (!data) return null;
  const p = data as Project;
  if (!s.group && !s.entities.includes(p.entity)) return null;
  const owner = p.owner_person ? s.person?.id === p.owner_person : !!p.owner_role && s.roles.map(basePost).includes(basePost(p.owner_role));
  if (!isCmm(s) && !owner) return null;
  if (p.status !== "open" && p.status !== "on_hold") return null;
  return { s, db, p };
}

/** S.A.M. adjusts the plan to the answers. Nothing is written. */
export async function proposeRework(id: string, extra?: string): Promise<{ ok: true; r: Rework } | { ok: false; error: string }> {
  const g = await guard(String(id)); if (!g) return { ok: false, error: "Not allowed, or the project is closed." };
  const { s, db, p } = g;
  try {
    const cur = await currentPlan(db, p); const fb = ownerFeedback(p, cur); const more = String(extra ?? "").trim().slice(0, 2000);
    if (!fb.answered && !fb.judged && more.length < 6) return { ok: false, error: "Answer a decision, give a verdict on an assumption, or say what must change: there is nothing to rework yet." };
    const { data: born } = await db.from("audit_log").select("after").eq("object_type", "project").eq("object_id", p.id).eq("action", "project_created_from_sam_plan").order("at", { ascending: false }).limit(1);
    const first = (((born ?? []) as { after: { goal?: string; context?: string } | null }[])[0]?.after ?? {}) as { goal?: string; context?: string };
    const r = await reworkPlan(db, { personId: s.person?.id ?? null }, p, cur, [first.goal ? `What the project must achieve: ${first.goal}` : "", first.context ? `Context: ${first.context}` : "", fb.text, more ? `The owner also asks: ${more}` : ""].filter(Boolean).join("\n"));
    return { ok: true, r: { plan: r.plan, settled: r.settled, judged: r.judged, ...diff(cur, r.plan), summaryBefore: cur.plan.summary, model: r.model } };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "S.A.M. could not rework the plan." }; }
}

/** What the owner ticked is written: tasks added, changed, set to Not needed; the summary, when asked. */
export async function applyRework(input: { id: string; plan: Plan; add: string[]; change: string[]; drop: string[]; summary: boolean; model?: string; settled?: Settled[]; judged?: Judged[] }): Promise<{ ok: true; done: { added: number; changed: number; dropped: number } } | { ok: false; error: string }> {
  const g = await guard(String(input.id)); if (!g) return { ok: false, error: "Not allowed, or the project is closed." };
  const { s, db, p } = g;
  const next = sanitizePlan(input.plan, null); const cur = await currentPlan(db, p); const d = diff(cur, next); // recomputed here: only what is still true is applied
  const pick = (a: unknown) => new Set((Array.isArray(a) ? a : []).map(String));
  const A = pick(input.add), C = pick(input.change), D = pick(input.drop);
  const add = d.add.filter((t) => A.has(t.key)), change = d.change.filter((c) => C.has(c.key)), drop = d.drop.filter((x) => D.has(x.key));
  if (!add.length && !change.length && !drop.length && !input.summary) return { ok: false, error: "Nothing is ticked." };
  const now = new Date().toISOString();
  // phases: the one the task names, by key then by label; a new one goes at the end
  const phaseId = new Map<string, string>(); let ord = cur.phases.reduce((m, x) => Math.max(m, x.ord), 0);
  const phaseOf = async (key: string): Promise<string | null> => {
    if (phaseId.has(key)) return phaseId.get(key)!;
    const label = next.phases.find((x) => x.key === key)?.label ?? key;
    const curKey = cur.plan.phases.findIndex((x) => x.key === key); // the phases of the plan are those of the project, in the same order
    const hit = (curKey >= 0 ? cur.phases[curKey] : undefined) ?? cur.phases.find((x) => x.label.trim().toLowerCase() === label.trim().toLowerCase());
    if (hit) { phaseId.set(key, hit.id); return hit.id; }
    const { data } = await db.from("project_phases").insert({ project_id: p.id, ord: ++ord, key, label }).select("id").single();
    const id = (data as { id: string } | null)?.id ?? null; if (id) phaseId.set(key, id); return id;
  };
  const idOf = new Map(cur.idOf); let tord = [...cur.tasks, ...cur.dropped].reduce((m, t) => Math.max(m, t.ord), 0);
  for (const t of add) {
    let key = t.key; while (idOf.has(key)) key += "_";
    const { data, error } = await db.from("project_tasks").insert({ project_id: p.id, phase_id: await phaseOf(t.phase), ord: ++tord, key, title: t.title, detail: t.detail ?? null, source: t.basis ?? t.source ?? null, owner_role: t.owner_role ?? null, days: t.days ?? null, link_kind: t.link_kind ?? null, link_ref: t.link_ref ?? null, kind: isKind(t.kind) ? t.kind : null }).select("id").single();
    if (error || !data) return { ok: false, error: error?.message ?? "A task could not be added." };
    idOf.set(t.key, (data as { id: string }).id);
  }
  for (const c of change) {
    const t = next.tasks.find((x) => x.key === c.key), id = idOf.get(c.key); if (!t || !id) continue;
    await db.from("project_tasks").update({ title: t.title, detail: t.detail ?? null, source: t.basis ?? t.source ?? null, owner_role: t.owner_role ?? null, days: t.days ?? null, phase_id: await phaseOf(t.phase), updated_at: now }).eq("id", id);
  }
  // "after": the tasks added and changed take the dependencies of the plan, on tasks that exist
  for (const key of [...add.map((t) => t.key), ...change.map((c) => c.key)]) {
    const t = next.tasks.find((x) => x.key === key), id = idOf.get(key); if (!t || !id) continue;
    await db.from("project_task_deps").delete().eq("task_id", id);
    const rows = [...new Set(t.deps ?? [])].map((k) => idOf.get(k)).filter((x): x is string => !!x && x !== id).map((x) => ({ task_id: id, depends_on: x }));
    if (rows.length) await db.from("project_task_deps").insert(rows);
  }
  const why = `Plan reworked on ${fr(today())} with the owner's answers: no longer needed`;
  for (const x of drop) { const id = idOf.get(x.key); if (id) await db.from("project_tasks").update({ status: "not_needed", not_needed_reason: why, updated_at: now }).eq("id", id).eq("status", "todo"); }
  const patch: Record<string, unknown> = { updated_at: now };
  if (input.summary) patch.description = briefAfter(p, next, (input.settled ?? []).slice(0, 12), (input.judged ?? []).slice(0, 12));
  await db.from("projects").update(patch).eq("id", p.id);
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "project", object_id: p.id, action: "project_reworked_with_sam", before: input.summary ? { description: p.description } : null,
    after: { model: String(input.model ?? "").slice(0, 80), added: add.map((t) => t.title), changed: change.map((c) => ({ task: c.title, what: c.what })), not_needed: drop.map((x) => x.title), summary_updated: !!input.summary, proposed: { add: d.add.length, change: d.change.length, drop: d.drop.length } } });
  await syncReworkTask(db, p);
  revalidatePath("/proj/boards"); revalidatePath(`/proj/boards/${p.id}`); revalidatePath("/home/tasks");
  return { ok: true, done: { added: add.length, changed: change.length, dropped: drop.length } };
}

/** The proposal is discarded: the answers count as seen (the block and the Inbox line clear), nothing changes in the plan. */
export async function dismissRework(id: string): Promise<{ ok: boolean }> {
  const g = await guard(String(id)); if (!g) return { ok: false };
  const { s, db, p } = g;
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "project", object_id: p.id, action: "project_rework_dismissed", after: null });
  await syncReworkTask(db, p);
  revalidatePath(`/proj/boards/${p.id}`); revalidatePath("/home/tasks");
  return { ok: true };
}
