"use server";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession, basePost, type Session } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { today } from "@/lib/authority";
import { QUALIFICATION_ITEMS, type Auditor } from "@/lib/compliance-registers";
import { formOf, registerDomain, type Accreditation, type Checklist } from "@/lib/auditor-forms";

/* COMP-05 · Internal auditors (ENR-CM-09 / PRO-CM-04): the desk keeps the register; the Accountable Manager (or the desk on his behalf) approves. */
const db = () => supabaseAdmin();
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };
const desk = (s: Session) => s.role === "cmm" || s.roles.map(basePost).some((r) => ["CMM", "SUPERADMIN"].includes(r));
const am = (s: Session) => s.role === "am" || s.roles.map(basePost).includes("AM");
async function me(): Promise<Session> { const s = await getSession(); if (!s) redirect("/login"); return s; }
async function auditor(id: string): Promise<Auditor> { const { data } = await db().from("auditors").select("*").eq("id", id).maybeSingle(); if (!data) fail("Auditor not found"); return data as Auditor; }
const touch = (id?: string | null) => { revalidatePath("/comp/auditors"); revalidatePath("/comp/over"); if (id) revalidatePath(`/comp/auditors?a=${id}`); };
const lines = (v: string | null) => (v ?? "").split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean);

export async function saveAuditor(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only.");
  const id = str(fd, "id");
  const row = { entities: fd.getAll("entities").map(String).filter(Boolean), domains: fd.getAll("domains").map(String).filter(Boolean), exclusions: lines(str(fd, "exclusions")), lead: !!fd.get("lead"), external: str(fd, "external"), note: str(fd, "note"), aliases: lines(str(fd, "aliases")) };
  if (id) { await db().from("auditors").update({ ...row, ...(str(fd, "name") ? { name: str(fd, "name") } : {}) }).eq("id", id); touch(id); return; }
  // 10/11 · a staff member (person) or an external auditor known by name only (L. Rudelle, Aero Services EI)
  const person = str(fd, "person"), name = str(fd, "name"); if (!person && !name) fail("Pick the person, or type the external auditor's name.");
  const { data, error } = await db().from("auditors").insert({ person_id: person, name: person ? null : name, ...row }).select("id").single();
  if (error) fail(error.message.includes("duplicate") ? "Already in the register." : error.message);
  await db().from("auditor_items").insert(QUALIFICATION_ITEMS.map((label, i) => ({ auditor_id: data.id, ord: i, label })));
  // 07/12 · the file is the accreditation of the entity (ENR-CM-09 / PRO-CM-04), opened in qualification
  const ents = row.entities.length ? row.entities : [s.entity === "ALL" ? s.entities[0] : s.entity];
  const { data: acc } = await db().from("auditor_accreditations").insert(ents.map((e) => ({ auditor_id: data.id, entity: e, kind: "auditor", status: "in_qualification", external_org: row.external, function: row.external ? "Subcontracted auditor" : "Auditor" }))).select("id");
  touch(); redirect(`/comp/auditors?acc=${(acc?.[0] as { id: string } | undefined)?.id ?? ""}#auditor`);
}
export async function saveItem(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only.");
  const id = String(fd.get("id")); const a = str(fd, "auditor");
  await db().from("auditor_items").update({ done: !!fd.get("done"), evidence: str(fd, "evidence"), on_date: str(fd, "on_date"), valid_until: str(fd, "valid_until") }).eq("id", id);
  touch(a);
}
export async function uploadDoc(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only.");
  const a = await auditor(String(fd.get("auditor")));
  const file = fd.get("file"); const name = str(fd, "name");
  let path: string | null = null, size: number | null = null, fname = name ?? "document";
  if (file instanceof File && file.size > 0) {
    if (file.size > 25 * 1024 * 1024) fail("File larger than 25 MB.");
    fname = name ?? file.name; const safe = file.name.replace(/[^\w.\-() ]+/g, "_"); const p = `${a.entities[0] ?? "ALL"}/auditors/${a.id}/${Date.now()}-${safe}`;
    const { error } = await db().storage.from("audits").upload(p, Buffer.from(await file.arrayBuffer()), { contentType: file.type || "application/octet-stream", upsert: true });
    if (error) fail(error.message); path = `audits/${p}`; size = file.size;
  } else if (!name && !str(fd, "url")) fail("A file, a link or a name.");
  const url = str(fd, "url"); if (url && !/^https?:\/\//i.test(url)) fail("The link must start with https://");
  await db().from("auditor_docs").insert({ auditor_id: a.id, entity: str(fd, "entity"), url, name: name ?? (url ? decodeURIComponent(url.split("/").pop() ?? "document") : fname), kind: str(fd, "kind"), path, size, issued_on: str(fd, "issued_on"), valid_until: str(fd, "valid_until"), uploaded_by: s.person?.id ?? null });
  touch(a.id);
}
export async function removeDoc(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only.");
  const { data } = await db().from("auditor_docs").select("path,auditor_id").eq("id", String(fd.get("id"))).maybeSingle();
  if (data?.path) await db().storage.from("audits").remove([String(data.path).replace(/^audits\//, "")]);
  await db().from("auditor_docs").delete().eq("id", String(fd.get("id"))); touch(data?.auditor_id ?? null);
}
/** Approval (AM, or the desk recording the AM's signed letter): approved for 3 years by default. */
export async function setStatus(fd: FormData) {
  const s = await me(); const a = await auditor(String(fd.get("id"))); const status = String(fd.get("status"));
  if (!desk(s) && !am(s)) fail("Accountable Manager or Compliance desk only.");
  const row: Record<string, unknown> = { status };
  if (status === "approved") { const { count } = await db().from("auditor_items").select("id", { count: "exact", head: true }).eq("auditor_id", a.id).eq("done", false); if ((count ?? 0) > 0 && !fd.get("force")) fail(`${count} qualification item(s) not done — tick them, or force the approval with a note.`); row.approved_by = s.person?.id ?? null; row.approved_on = str(fd, "approved_on") ?? today(); row.valid_until = str(fd, "valid_until") ?? new Date(Date.parse(String(row.approved_on)) + 3 * 365.25 * 86_400_000).toISOString().slice(0, 10); }
  if (str(fd, "note")) row.note = `${a.note ? a.note + "\n" : ""}${today()} · ${status}: ${str(fd, "note")}`;
  await db().from("auditors").update(row).eq("id", a.id);
  await db().from("audit_log").insert({ actor: s.person?.id ?? null, entity: a.entities[0] ?? null, object_type: "auditor", object_id: a.id, action: `auditor_${status}`, after: row });
  touch(a.id);
}

/* ---------- 07/12 · the accreditation of an auditor for an entity: the ENR-CM-09 line and the PRO-CM-04 checklist (CMM) ---------- */
/** The register row follows its accreditations (entities, domains, exclusions, status): the check of an audit's lead reads it. */
async function syncAuditor(auditorId: string) {
  const { data } = await db().from("auditor_accreditations").select("*").eq("auditor_id", auditorId).eq("kind", "auditor");
  const acc = (data ?? []) as Accreditation[]; if (!acc.length) return;
  const live = acc.filter((a) => a.status === "active");
  const domains = [...new Set(live.flatMap((a) => Object.entries(a.checklist?.scope ?? {}).filter(([, v]) => v === "yes").map(([k]) => registerDomain(k))))];
  await db().from("auditors").update({
    entities: [...new Set(acc.filter((a) => ["active", "in_qualification"].includes(a.status)).map((a) => a.entity))],
    domains, exclusions: [...new Set(live.map((a) => a.limitation).filter(Boolean))] as string[],
    status: live.length ? "approved" : acc.some((a) => a.status === "in_qualification") ? "in_qualification" : "withdrawn",
    approved_on: live.map((a) => a.decided_on).filter(Boolean).sort().at(-1) ?? null, valid_until: null,
    external: acc.map((a) => a.external_org).find(Boolean) ?? null,
  }).eq("id", auditorId);
}
export async function saveAccreditation(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only: the CMM grants the accreditation (PRO-CM-04 §4).");
  const id = str(fd, "id"); const { data: cur } = id ? await db().from("auditor_accreditations").select("*").eq("id", id).maybeSingle() : { data: null };
  if (!cur) fail("Accreditation not found.");
  const a = cur as Accreditation; const f = formOf(a.entity);
  const criteria: Checklist["criteria"] = {};
  for (const c of f.criteria) criteria[c.key] = { met: (str(fd, `c_${c.key}_met`) ?? "") as "yes" | "no" | "na" | "", evidence: str(fd, `c_${c.key}_ev`) ?? undefined, remark: str(fd, `c_${c.key}_rm`) ?? undefined };
  const scope: Checklist["scope"] = {}, knowledge: Record<string, string> = {}, scope_note: Record<string, string> = {};
  for (const d of f.fields) { scope[d] = (str(fd, `s_${d}`) ?? "") as "yes" | "no" | ""; if (fd.get(`k_${d}`)) knowledge[d] = "yes"; const n = str(fd, `n_${d}`); if (n) scope_note[d] = n; }
  const checklist: Checklist = { third_party: f.thirdParty ? { name: str(fd, "tp_name") ?? undefined, contract: str(fd, "tp_contract") ?? undefined, impartiality: str(fd, "tp_impartiality") ?? undefined } : undefined, criteria, knowledge, scope, scope_note, limitations: str(fd, "limitations") ?? undefined };
  const decision = str(fd, "decision") as "yes" | "no" | null;
  const status = str(fd, "status") ?? (decision === "yes" ? "active" : a.status);
  const row = { checklist, decision, decided_on: str(fd, "decided_on") ?? (decision ? today() : null), decided_by: str(fd, "decided_by") ?? (decision ? `${s.name} (CMM)` : null),
    domains: f.fields.filter((d) => scope[d] === "yes"), limitation: str(fd, "limitation"), function: str(fd, "function"), external_org: str(fd, "external_org"), training_date: str(fd, "training_date"),
    status, expiry: str(fd, "expiry"), expiry_note: str(fd, "expiry_note"), list_ref: str(fd, "list_ref"), note: str(fd, "note"), updated_at: new Date().toISOString() };
  if (decision === "yes" && f.criteria.some((c) => !criteria[c.key]?.met)) fail("Every criterion needs an answer (yes / no / N/A) before the accreditation is granted.");
  await db().from("auditor_accreditations").update(row).eq("id", a.id);
  await db().from("audit_log").insert({ actor: s.person?.id ?? null, entity: a.entity, object_type: "auditor_accreditation", object_id: a.id, action: "accreditation_saved", after: { decision, status, domains: row.domains } });
  await syncAuditor(a.auditor_id);
  touch(a.auditor_id); revalidatePath(`/comp/auditors?acc=${a.id}`);
}
/** Add an entity to an auditor already in the register (or an investigator line). */
export async function addAccreditation(fd: FormData) {
  const s = await me(); if (!desk(s)) fail("Compliance desk only.");
  const auditorId = String(fd.get("auditor")); const entity = str(fd, "entity"); const kind = str(fd, "kind") === "investigator" ? "investigator" : "auditor";
  if (!entity) fail("Choose the entity.");
  const { data, error } = await db().from("auditor_accreditations").insert({ auditor_id: auditorId, entity, kind, status: kind === "investigator" ? "active" : "in_qualification", function: str(fd, "function") }).select("id").single();
  if (error) fail(error.message.includes("duplicate") ? "Already on that list." : error.message);
  await syncAuditor(auditorId); touch(auditorId); redirect(`/comp/auditors?acc=${data.id}#auditor`);
}
