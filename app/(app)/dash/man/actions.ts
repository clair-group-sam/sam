"use server";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession, basePost, type Session } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { MAIN_DEPARTMENT, totals, type MpStaff, type MpTask } from "@/lib/manpower";

/* MAN-01 · Manpower plan: kept by the Compliance and Safety desk; every change is written in the audit log, and a review of the plan
 * (with its reason) keeps the figures of the day. */
const db = () => supabaseAdmin();
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };
const num = (fd: FormData, k: string) => { const raw = String(fd.get(k) ?? "").trim(); if (!raw) return null; const v = Number(raw.replace(",", ".")); return Number.isFinite(v) && v >= 0 ? v : null; };
async function desk(entity: string): Promise<Session> {
  const s = await getSession(); if (!s) redirect("/login");
  if (!(s.role === "cmm" || s.roles.map(basePost).some((r) => ["CMM", "SM", "SUPERADMIN"].includes(r)))) fail("Reserved to Compliance and to the Safety Manager.");
  if (!["ASJMT", "ASJFR", "ASFFR", "ASTFR"].includes(entity) || (!s.group && !s.entities.includes(entity))) fail("Entity outside your scope.");
  return s;
}
const log = (s: Session, entity: string, type: string, id: string, action: string, before: unknown, after: unknown) => db().from("audit_log").insert({ actor: s.person?.id ?? null, entity, object_type: type, object_id: id, action, before: before ?? null, after: after ?? null });
const done = () => { revalidatePath("/dash/man"); };

export async function saveTask(fd: FormData) {
  const entity = String(fd.get("entity") ?? ""); const s = await desk(entity); const id = str(fd, "id");
  const basis = str(fd, "basis") ?? "weekly"; if (!["weekly", "monthly", "yearly"].includes(basis)) fail("Per week, per month or per year.");
  const hours = num(fd, "hours"); const task = str(fd, "task"); const block = str(fd, "block_new") ?? str(fd, "block"); const theme = str(fd, "theme_new") ?? str(fd, "theme");
  if (!task || !block || !theme || hours === null) fail("A task, its block, its theme and its hours.");
  const department = str(fd, "department_new") ?? str(fd, "department") ?? MAIN_DEPARTMENT;
  const row = { entity, department, block, theme, task, basis, hours, note: str(fd, "note"), updated_at: new Date().toISOString(), updated_by: s.person?.id ?? null };
  const { data: all } = await db().from("manpower_tasks").select("id,block,block_ord,theme,theme_ord,ord").eq("entity", entity).eq("department", department);
  const A = ((all ?? []) as (Pick<MpTask, "id" | "block" | "block_ord" | "theme" | "theme_ord" | "ord">)[]).filter((x) => x.id !== id);
  // a task goes at the end of its theme; a new theme at the end of its block; a new block at the end
  const b = A.find((x) => x.block === block); const t = A.find((x) => x.block === block && x.theme === theme);
  const place = () => ({ block_ord: b?.block_ord ?? Math.max(0, ...A.map((x) => x.block_ord)) + 1, theme_ord: t?.theme_ord ?? Math.max(0, ...A.filter((x) => x.block === block).map((x) => x.theme_ord)) + 1, ord: Math.max(0, ...A.filter((x) => x.block === block && x.theme === theme).map((x) => x.ord)) + 1 });
  if (id) {
    const { data: before } = await db().from("manpower_tasks").select("*").eq("id", id).eq("entity", entity).maybeSingle(); if (!before) fail("Task not found.");
    const B = before as MpTask; const moved = B.block !== block || B.theme !== theme || B.department !== department;
    const { error } = await db().from("manpower_tasks").update(moved ? { ...row, ...place() } : row).eq("id", id); if (error) fail(error.message);
    await log(s, entity, "manpower_task", id, "manpower_task_saved", before, row);
  } else {
    const { data: ins, error } = await db().from("manpower_tasks").insert({ ...row, ...place() }).select("id").single(); if (error || !ins) fail(error?.message ?? "Not added");
    await log(s, entity, "manpower_task", (ins as { id: string }).id, "manpower_task_added", null, row);
  }
  done();
}
export async function removeTask(fd: FormData) {
  const entity = String(fd.get("entity") ?? ""); const s = await desk(entity); const id = String(fd.get("id") ?? "");
  const { data: before } = await db().from("manpower_tasks").select("*").eq("id", id).eq("entity", entity).maybeSingle(); if (!before) return;
  await db().from("manpower_tasks").delete().eq("id", id); await log(s, entity, "manpower_task", id, "manpower_task_removed", before, null); done();
}
export async function saveStaff(fd: FormData) {
  const entity = String(fd.get("entity") ?? ""); const s = await desk(entity); const id = str(fd, "id");
  const title = str(fd, "title"); const fte = num(fd, "fte"); if (!title || fte === null) fail("A position and its share of a full time.");
  const weekly = num(fd, "weekly_hours") ?? Math.round(fte * 40 * 10) / 10;
  const department = str(fd, "department_new") ?? str(fd, "department") ?? MAIN_DEPARTMENT;
  const row = { entity, department, title, fte, weekly_hours: weekly, note: str(fd, "note"), updated_at: new Date().toISOString(), updated_by: s.person?.id ?? null };
  if (id) {
    const { data: before } = await db().from("manpower_staff").select("*").eq("id", id).eq("entity", entity).maybeSingle(); if (!before) fail("Position not found.");
    const { error } = await db().from("manpower_staff").update(row).eq("id", id); if (error) fail(error.message);
    await log(s, entity, "manpower_staff", id, "manpower_staff_saved", before, row);
  } else {
    const { data: all } = await db().from("manpower_staff").select("ord").eq("entity", entity).eq("department", department);
    const { data: ins, error } = await db().from("manpower_staff").insert({ ...row, ord: Math.max(0, ...((all ?? []) as { ord: number }[]).map((x) => x.ord)) + 1 }).select("id").single(); if (error || !ins) fail(error?.message ?? "Not added");
    await log(s, entity, "manpower_staff", (ins as { id: string }).id, "manpower_staff_added", null, row);
  }
  done();
}
export async function removeStaff(fd: FormData) {
  const entity = String(fd.get("entity") ?? ""); const s = await desk(entity); const id = String(fd.get("id") ?? "");
  const { data: before } = await db().from("manpower_staff").select("*").eq("id", id).eq("entity", entity).maybeSingle(); if (!before) return;
  await db().from("manpower_staff").delete().eq("id", id); await log(s, entity, "manpower_staff", id, "manpower_staff_removed", before, null); done();
}
/** The plan has been reviewed: the reason, and the figures of the day, are kept (the "Track changes" of the form). */
export async function recordReview(fd: FormData) {
  const entity = String(fd.get("entity") ?? ""); const s = await desk(entity); const reason = str(fd, "reason"); if (!reason) fail("Say what was reviewed or changed.");
  const department = str(fd, "department") ?? MAIN_DEPARTMENT; // MAN-06 · a review is the review of one department: its figures are not mixed with the others
  const [{ data: t }, { data: st }] = await Promise.all([db().from("manpower_tasks").select("basis,hours").eq("entity", entity).eq("department", department), db().from("manpower_staff").select("weekly_hours,fte").eq("entity", entity).eq("department", department)]);
  const T = totals((t ?? []) as Pick<MpTask, "basis" | "hours">[], (st ?? []) as Pick<MpStaff, "weekly_hours" | "fte">[]);
  const row = { entity, department, label: str(fd, "label"), reason, reviewed_on: str(fd, "reviewed_on") ?? new Date().toISOString().slice(0, 10), needed_hours: T.needed, available_hours: T.available, fte: T.fte, by_person: s.person?.id ?? null, by_name: s.name };
  const { data: ins, error } = await db().from("manpower_reviews").insert(row).select("id").single(); if (error || !ins) fail(error?.message ?? "Not recorded");
  await log(s, entity, "manpower_review", (ins as { id: string }).id, "manpower_reviewed", null, row); done();
}
