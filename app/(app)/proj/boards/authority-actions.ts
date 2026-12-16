"use server";
/* 16/12/2026 (Guillaume, T7-AVG) · « Authorities – Forms & Exchanges »: the order of the authorities of a project, the exchanges
 * recorded by hand (a question to ask, an answer received). An answer never changes a task or a form by itself: it counts as a new
 * answer for the rework of the plan, where S.A.M. proposes and the owner validates. Everything is in the audit log. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { fail } from "@/lib/fail";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import { isCompliancePost } from "@/lib/compliance-posts";
import { syncReworkTask } from "@/lib/rework-pending";
import type { Project } from "@/lib/projects";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => str(fd, k) || null;
async function guard(id: string) {
  const s = await getSession(); if (!s) fail("Not signed in");
  const db = supabaseAdmin();
  const { data } = await db.from("projects").select("*").eq("id", id).maybeSingle(); if (!data) fail("Project not found");
  const p = data as Project;
  if (!s.group && !s.entities.includes(p.entity)) fail("Out of scope");
  const owner = p.owner_person ? s.person?.id === p.owner_person : !!p.owner_role && s.roles.map(basePost).includes(basePost(p.owner_role));
  const may = isCmm(s) || owner || isCompliancePost(s.roles.map(basePost));
  return { s, db, p, may };
}
const audit = (db: ReturnType<typeof supabaseAdmin>, actor: string | null, p: Project, action: string, after: unknown) =>
  db.from("audit_log").insert({ actor, entity: p.entity, object_type: "project", object_id: p.id, action, after });

/** The order of the blocks, as dragged on the page. */
export async function saveAuthorityOrder(id: string, order: string[]): Promise<{ ok: boolean; error?: string }> {
  const { s, db, p, may } = await guard(String(id)); if (!may) return { ok: false, error: "Not allowed" };
  const clean = [...new Set((Array.isArray(order) ? order : []).map((x) => String(x).slice(0, 20)).filter(Boolean))].slice(0, 20);
  const { error } = await db.from("projects").update({ authority_order: clean }).eq("id", p.id);
  if (error) return { ok: false, error: error.message };
  await audit(db, s.person?.id ?? null, p, "project_authority_order", { order: clean });
  revalidatePath(`/proj/boards/${p.id}`);
  return { ok: true };
}

async function attach(db: ReturnType<typeof supabaseAdmin>, p: Project, exchangeId: string, file: FormDataEntryValue | null, by: string | null) {
  if (!(file instanceof File) || !file.size) return;
  if (file.size > 25 * 1024 * 1024) fail("File larger than 25 MB.");
  const safe = file.name.replace(/[^\w.\-() ]+/g, "_"); const key = `${p.entity}/projects/${p.id}/exchanges/${exchangeId}/${safe}`;
  const { error } = await db.storage.from("evidence").upload(key, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "application/octet-stream", upsert: true });
  if (error) fail(error.message);
  await db.from("project_task_files").insert({ task_id: null, exchange_id: exchangeId, project_id: p.id, name: safe, path: `evidence/${key}`, size: file.size, uploaded_by: by });
}
/** « + Add an exchange »: a question to ask (or asked), or an answer received; with another authority, the same exchange in its block. */
export async function addExchange(formData: FormData) {
  const { s, db, p, may } = await guard(str(formData, "id")); if (!may) fail("Not allowed");
  const authority = str(formData, "authority"); const subject = str(formData, "subject").slice(0, 300);
  if (!authority || !subject) fail("Give the subject of the exchange.");
  const direction = str(formData, "direction") === "received" ? "received" : "asked";
  const answer = opt(formData, "answer");
  const status = answer ? "answered" : str(formData, "status") === "asked" ? "asked" : direction === "received" ? "answered" : "to_ask";
  const at = opt(formData, "at") ?? new Date().toISOString().slice(0, 10);
  const row = { project_id: p.id, authority, at, subject, direction, counterpart: opt(formData, "counterpart"), status, question: opt(formData, "question"), answer, answered_at: status === "answered" ? at : null,
    impacts: formData.getAll("impacts").map(String).filter(Boolean), owner_role: opt(formData, "owner_role")?.toUpperCase() ?? null, created_by: s.person?.id ?? null };
  const { data, error } = await db.from("project_exchanges").insert(row).select("id").single(); if (error || !data) fail(`Not saved: ${error?.message ?? "no answer"}`);
  const id = (data as { id: string }).id;
  const also = opt(formData, "also");
  if (also && also !== authority) { const { data: tw } = await db.from("project_exchanges").insert({ ...row, authority: also, link_id: id }).select("id").single(); if (tw) await db.from("project_exchanges").update({ link_id: (tw as { id: string }).id }).eq("id", id); }
  await attach(db, p, id, formData.get("file"), s.person?.id ?? null);
  await audit(db, s.person?.id ?? null, p, status === "answered" ? "project_exchange_answered" : "project_exchange_added", { authority, subject, direction, status, also });
  if (status === "answered") await syncReworkTask(db, p);
  revalidatePath(`/proj/boards/${p.id}`);
  redirect(`/proj/boards/${p.id}?view=auth${status === "answered" ? `&exchange=${id}` : ""}#auth-${encodeURIComponent(authority)}`);
}
/** The answer of the authority to a question recorded here (and to its twin in the other block). S.A.M. then proposes. */
export async function answerExchange(formData: FormData) {
  const { s, db, p, may } = await guard(str(formData, "id")); if (!may) fail("Not allowed");
  const ex = str(formData, "exchange_id"); const answer = str(formData, "answer").slice(0, 3000); if (answer.length < 2) fail("Write the answer received.");
  const at = opt(formData, "answered_at") ?? new Date().toISOString().slice(0, 10);
  const { data: e } = await db.from("project_exchanges").select("*").eq("id", ex).eq("project_id", p.id).maybeSingle(); if (!e) fail("This exchange no longer exists: reload the page.");
  const ids = [ex, (e as { link_id: string | null }).link_id].filter((x): x is string => !!x);
  const { error } = await db.from("project_exchanges").update({ answer, answered_at: at, status: "answered", impacts: formData.getAll("impacts").map(String).filter(Boolean), updated_at: new Date().toISOString() }).in("id", ids);
  if (error) fail(`Not saved: ${error.message}`);
  await attach(db, p, ex, formData.get("file"), s.person?.id ?? null);
  await audit(db, s.person?.id ?? null, p, "project_exchange_answered", { subject: (e as { subject: string }).subject, authority: (e as { authority: string }).authority, answer: answer.slice(0, 300) });
  await syncReworkTask(db, p);
  revalidatePath(`/proj/boards/${p.id}`);
  redirect(`/proj/boards/${p.id}?view=auth&exchange=${ex}#rework`);
}
/** A question recorded « To ask » is now asked. */
export async function markExchangeAsked(formData: FormData) {
  const { s, db, p, may } = await guard(str(formData, "id")); if (!may) fail("Not allowed");
  const ex = str(formData, "exchange_id");
  const { data: e } = await db.from("project_exchanges").select("id,link_id,subject").eq("id", ex).eq("project_id", p.id).maybeSingle(); if (!e) fail("This exchange no longer exists: reload the page.");
  const ids = [ex, (e as { link_id: string | null }).link_id].filter((x): x is string => !!x);
  const { error } = await db.from("project_exchanges").update({ status: "asked", at: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() }).in("id", ids).eq("status", "to_ask");
  if (error) fail(`Not saved: ${error.message}`);
  await audit(db, s.person?.id ?? null, p, "project_exchange_asked", { subject: (e as { subject: string }).subject });
  revalidatePath(`/proj/boards/${p.id}`);
}
