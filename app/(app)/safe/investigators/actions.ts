"use server";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession, basePost, type Session } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";

/* SAF · Qualified internal investigators (ENR-CM-09 §1.2), kept in Safety (09/12, Guillaume). The Safety Manager and Compliance keep
 * the list; a line is never deleted: it is withdrawn, with its note, so that the history of who was qualified when stays. */
const db = () => supabaseAdmin();
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || null; };
const desk = (s: Session) => s.role === "cmm" || s.roles.map(basePost).some((r) => ["CMM", "SM", "SUPERADMIN"].includes(r));
async function me(): Promise<Session> { const s = await getSession(); if (!s) redirect("/login"); if (!desk(s)) fail("Reserved to the Safety Manager and to Compliance."); return s; }
const inScope = (s: Session, e: string) => s.group || s.entities.includes(e);
const touch = () => { revalidatePath("/safe/investigators"); revalidatePath("/comp/auditors"); };
const domainsOf = (v: string | null) => (v ?? "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);

/** A person joins the list of an entity: someone of the staff, or a name. The person's register line is reused when there is one. */
export async function addInvestigator(fd: FormData) {
  const s = await me(); const entity = str(fd, "entity"); if (!entity || !inScope(s, entity)) fail("Choose the entity.");
  const person = str(fd, "person"), name = str(fd, "name"); if (!person && !name) fail("Pick the person, or type the name.");
  let auditorId: string | null = null;
  if (person) { const { data } = await db().from("auditors").select("id").eq("person_id", person).maybeSingle(); auditorId = (data as { id: string } | null)?.id ?? null; }
  else { const { data } = await db().from("auditors").select("id").ilike("name", name!).limit(1); auditorId = ((data ?? []) as { id: string }[])[0]?.id ?? null; }
  if (!auditorId) {
    // not an auditor: the register line only carries the name; it is on no audit list
    const { data, error } = await db().from("auditors").insert({ person_id: person, name: person ? null : name, entities: [], status: "withdrawn", external: str(fd, "external_org"), note: "Investigator only (Safety): not on a list of auditors" }).select("id").single();
    if (error || !data) fail(error?.message ?? "Not created");
    auditorId = (data as { id: string }).id;
  }
  const row = { auditor_id: auditorId, entity, kind: "investigator", status: "active", function: str(fd, "function"), domains: domainsOf(str(fd, "domains")), external_org: str(fd, "external_org"), training_date: str(fd, "training_date") };
  const { data: ins, error } = await db().from("auditor_accreditations").insert(row).select("id").single();
  if (error || !ins) fail(error?.message.includes("duplicate") ? "Already on the list of this entity." : error?.message ?? "Not added");
  await db().from("audit_log").insert({ actor: s.person?.id ?? null, entity, object_type: "investigator", object_id: (ins as { id: string }).id, action: "investigator_added", after: row });
  touch(); redirect(`/safe/investigators?open=${(ins as { id: string }).id}`);
}

export async function saveInvestigator(fd: FormData) {
  const s = await me(); const id = String(fd.get("id") ?? "");
  const { data: cur } = await db().from("auditor_accreditations").select("*").eq("id", id).eq("kind", "investigator").maybeSingle();
  const before = cur as { id: string; entity: string } | null; if (!before || !inScope(s, before.entity)) fail("Line not found.");
  const status = str(fd, "status") ?? "active"; if (!["active", "in_qualification", "suspended", "withdrawn"].includes(status)) fail("Status not known.");
  const row = { function: str(fd, "function"), domains: domainsOf(str(fd, "domains")), external_org: str(fd, "external_org"), training_date: str(fd, "training_date"), status, expiry: str(fd, "expiry"), expiry_note: str(fd, "expiry_note"), limitation: str(fd, "limitation"), list_ref: str(fd, "list_ref"), note: str(fd, "note"), updated_at: new Date().toISOString() };
  const { error } = await db().from("auditor_accreditations").update(row).eq("id", id); if (error) fail(error.message);
  await db().from("audit_log").insert({ actor: s.person?.id ?? null, entity: before!.entity, object_type: "investigator", object_id: id, action: "investigator_saved", before: cur, after: row });
  touch(); redirect(`/safe/investigators?open=${id}`);
}
