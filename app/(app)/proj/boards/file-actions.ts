"use server";
import { revalidatePath } from "next/cache";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import type { Project } from "@/lib/projects";
import { mimeOf, readText } from "@/lib/doc-text";

/* PRJ-05 · the documents of a project: put in the folder of the project (several at once), the text read by S.A.M., removed. */
async function guard(id: string, writing: boolean) {
  const s = await getSession(); if (!s) return null;
  const db = supabaseAdmin();
  const { data } = await db.from("projects").select("*").eq("id", id).maybeSingle(); if (!data) return null;
  const p = data as Project;
  if (!s.group && !s.entities.includes(p.entity)) return null;
  const owner = p.owner_person ? s.person?.id === p.owner_person : !!p.owner_role && s.roles.map(basePost).includes(basePost(p.owner_role));
  if (writing && !isCmm(s) && !owner) return null;
  return { s, db, p };
}
const log = (db: ReturnType<typeof supabaseAdmin>, s: { person: { id: string } | null }, p: Project, action: string, after: unknown) => db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: p.entity, object_type: "project", object_id: p.id, action, after });

export async function uploadProjectFiles(fd: FormData): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const g = await guard(String(fd.get("id") ?? ""), true); if (!g) return { ok: false, error: "Only Compliance and the owner of the project put documents in its folder." };
  const { s, db, p } = g;
  const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { ok: false, error: "Choose one or more documents." };
  const ids: string[] = [];
  for (const file of files) {
    if (file.size > 10 * 1024 * 1024) return { ok: false, error: `${file.name}: larger than 10 MB. Put it alone, or compress it.` };
    const safe = file.name.replace(/[^\w.\-() ]+/g, "_");
    const key = `${p.entity}/projects/${p.id}/project/${Date.now().toString(36)}-${safe}`;
    const mime = mimeOf(safe, file.type);
    const { error } = await db.storage.from("evidence").upload(key, Buffer.from(await file.arrayBuffer()), { contentType: mime, upsert: false });
    if (error) return { ok: false, error: `${file.name}: ${error.message}` };
    const { data } = await db.from("project_task_files").insert({ task_id: null, project_id: p.id, name: safe, path: `evidence/${key}`, size: file.size, mime, uploaded_by: s.person?.id ?? null }).select("id").single();
    if (data) ids.push((data as { id: string }).id);
  }
  await log(db, s, p, "project_files_added", { names: files.map((f) => f.name) });
  revalidatePath(`/proj/boards/${p.id}`);
  return { ok: true, ids };
}

/** S.A.M. reads the text of one document of the project (scans and photos included) and keeps it beside the document. */
export async function readProjectFileText(id: string, fileId: string): Promise<{ ok: true; status: string; chars: number; note: string | null } | { ok: false; error: string }> {
  const g = await guard(String(id), false); if (!g) return { ok: false, error: "Not allowed." };
  const { s, db, p } = g;
  const { data } = await db.from("project_task_files").select("id,name,path,mime").eq("id", String(fileId)).eq("project_id", p.id).maybeSingle();
  if (!data) return { ok: false, error: "Document not found." };
  const f = data as { id: string; name: string; path: string | null; mime: string | null };
  const r = await readText(db, f, { personId: s.person?.id ?? null, entity: p.entity });
  await db.from("project_task_files").update({ text: r.text, text_status: r.status, text_note: r.note, text_at: new Date().toISOString() }).eq("id", f.id);
  revalidatePath(`/proj/boards/${p.id}`);
  return { ok: true, status: r.status, chars: r.text?.length ?? 0, note: r.note };
}

export async function removeProjectFile(id: string, fileId: string): Promise<{ ok: boolean; error?: string }> {
  const g = await guard(String(id), true); if (!g) return { ok: false, error: "Not allowed." };
  const { s, db, p } = g;
  const { data } = await db.from("project_task_files").select("id,name,path").eq("id", String(fileId)).eq("project_id", p.id).maybeSingle();
  if (!data) return { ok: true };
  const f = data as { id: string; name: string; path: string | null };
  if (f.path?.startsWith("evidence/")) await db.storage.from("evidence").remove([f.path.slice(9)]);
  await db.from("project_task_files").delete().eq("id", f.id);
  await log(db, s, p, "task_file_removed", { name: f.name });
  revalidatePath(`/proj/boards/${p.id}`);
  return { ok: true };
}
