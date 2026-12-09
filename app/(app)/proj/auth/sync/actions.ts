"use server";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isCmm } from "@/lib/revisions";
import { applySync, autoApply, parseLines } from "@/lib/portal-sync";
import { basePost } from "@/lib/session";

/* PRJ-05 · portal readings: record what was read, then apply the lines the Compliance desk ticked. */
async function desk() { const s = await getSession(); if (!s) redirect("/login"); if (!isCmm(s)) fail("Compliance desk only."); return s; }
export async function recordReading(fd: FormData) {
  const s = await desk();
  const read_on = String(fd.get("read_on") ?? "").trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(read_on)) fail("Date of the reading missing.");
  let raw: unknown; try { raw = JSON.parse(String(fd.get("lines") ?? "")); } catch { fail("The reading is not valid JSON: paste the list as the CAA point produced it."); }
  const lines = parseLines(raw); if (!lines.length) fail("No line recognised (expected: entity, number or title, status…).");
  const out = lines.filter((l) => !s.group && !s.entities.includes(l.entity)); if (out.length) fail(`Out of your scope: ${[...new Set(out.map((l) => l.entity))].join(", ")}.`);
  const { data, error } = await supabaseAdmin().from("portal_readings").insert({ read_on, source: String(fd.get("source") ?? "").trim() || null, entities: [...new Set(lines.map((l) => l.entity))], lines: raw, created_by: s.person?.id ?? null }).select("id").single();
  if (error || !data) redirect(`/proj/auth/sync?err=${encodeURIComponent(`Reading not saved: ${error?.message ?? "unknown"}`)}`);
  redirect(`/proj/auth/sync/${(data as unknown as { id: string }).id}`);
}
/** A finding of the authority that S.A.M. does not hold: opened as the portal reads it (title, text, level, reference, dates), to analyse.
 *  One click by Compliance; the owner post is Compliance until it names the nominated person who answers. */
export async function openFindingFromReading(fd: FormData) {
  const s = await desk(); const id = String(fd.get("id")); const key = String(fd.get("open") ?? "");
  const db = supabaseAdmin();
  const { data: rd } = await db.from("portal_readings").select("read_on,source,lines").eq("id", id).maybeSingle();
  const reading = rd as { read_on: string; source: string | null; lines: unknown } | null; if (!reading) fail("Reading not found");
  const l = parseLines(reading.lines).find((x) => x.key === key && x.kind === "finding"); if (!l) fail("Line not found");
  if (!s.group && !s.entities.includes(l.entity)) fail("Out of scope");
  const { data: dup } = await db.from("findings").select("id").eq("entity", l.entity).eq("authority_ref", l.number).limit(1);
  if (dup?.length) redirect(`/comp/find/${(dup[0] as { id: string }).id}`);
  const { nextFindingNumber, syncFindingTasks } = await import("@/lib/findings");
  const lv = /obs/i.test(l.level ?? "") ? "obs" : (/([123])/.exec(l.level ?? "") ?? [])[1] ?? "2";
  const authority = /meteor|dsac/i.test(`${reading.source} ${l.url ?? ""}`) ? "DSAC" : /tmcad|centrik/i.test(`${reading.source} ${l.url ?? ""}`) ? "TM-CAD" : null;
  const row = { entity: l.entity, number: await nextFindingNumber(db, l.entity), source: "authority", authority, authority_ref: l.number, audit_ref: l.origin, level: lv, requirement: l.requirement, title: l.title.slice(0, 300), description: l.description,
    owner_role: "CMM", notified: l.notified ?? reading.read_on, due: l.due, status: "open", portal_status: l.status, portal_read_on: reading.read_on, imported_from: `portal reading ${reading.read_on}`, created_by: s.person?.id ?? null };
  const { data, error } = await db.from("findings").insert(row).select("*").single();
  if (error || !data) fail(error?.message ?? "Finding not created");
  await syncFindingTasks(db, data as never);
  await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: l.entity, object_type: "finding", object_id: (data as { id: string }).id, action: "finding_created", after: { ...row, via: "portal_reading", reading: id } });
  revalidatePath("/comp/find"); revalidatePath(`/proj/auth/sync/${id}`); revalidatePath("/home/tasks");
  redirect(`/comp/find/${(data as { id: string }).id}`);
}
/** 24/11 · the findings the authority has closed and S.A.M. still holds open: the status of the portal is copied to S.A.M. by the desk,
 *  one finding ("close") or all of them at once ("all"), with the date the authority closed each (the date of the reading unless another is given). */
export async function closeFindingFromReading(fd: FormData) {
  const s = await desk(); const id = String(fd.get("id")); const key = String(fd.get("close") ?? "");
  const db = supabaseAdmin();
  const { data: rd } = await db.from("portal_readings").select("read_on,source,lines").eq("id", id).maybeSingle();
  const reading = rd as { read_on: string; source: string | null; lines: unknown } | null; if (!reading) fail("Reading not found");
  const lines = parseLines(reading.lines);
  const { planSync } = await import("@/lib/portal-sync"); const { syncFindingTasks } = await import("@/lib/findings"); const { fr: frd } = await import("@/lib/dates");
  const todo = (await planSync(db, lines, reading.read_on, {})).proposals.filter((p) => p.line.closed && p.id && (key === "all" || p.line.key === key) && (s.group || s.entities.includes(p.line.entity)));
  if (!todo.length) redirect(`/proj/auth/sync/${id}?msg=${encodeURIComponent("Nothing to close: already closed in S.A.M.")}`);
  const done: string[] = []; const failed: string[] = [];
  for (const p of todo) { const l = p.line;
    const given = String(fd.get(`closed_on_${l.key}`) ?? ""); const on = /^\d{4}-\d{2}-\d{2}$/.test(given) && given <= reading.read_on ? given : reading.read_on;
    const authority = /meteor|dsac/i.test(`${reading.source} ${l.url ?? ""}`) ? "DSAC" : /tmcad|centrik/i.test(`${reading.source} ${l.url ?? ""}`) ? "TM-CAD" : "the authority";
    const now = new Date().toISOString();
    const patch = { status: "closed", closed_at: now, closed_by: s.person?.id ?? null, closed_note: `Closed by ${authority} on ${frd(on)} (“${l.status}” read on the portal on ${frd(reading.read_on)})`, effective_closed_on: on, portal_status: l.status, portal_read_on: reading.read_on, updated_at: now };
    const { data, error } = await db.from("findings").update(patch).eq("id", p.id!).select("*").single();
    if (error || !data) { failed.push(`${p.holds}: ${error?.message ?? "not closed"}`); continue; }
    await syncFindingTasks(db, data as never);
    await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: l.entity, object_type: "finding", object_id: p.id!, action: "finding_close", after: { ...patch, via: "portal_reading", reading: id, together: key === "all" ? todo.length : 1 } });
    revalidatePath(`/comp/find/${p.id}`); done.push(String(p.holds).split(" ")[0]);
  }
  revalidatePath("/comp/find"); revalidatePath(`/proj/auth/sync/${id}`); revalidatePath("/home/tasks");
  redirect(`/proj/auth/sync/${id}?msg=${encodeURIComponent(`${done.length} finding${done.length === 1 ? "" : "s"} closed in S.A.M. as on the portal${done.length ? ": " + done.join(", ") : ""}.${failed.length ? " Not closed: " + failed.join("; ") : ""}`)}`);
}
export async function applyReading(fd: FormData) {
  const s = await desk(); const id = String(fd.get("id"));
  const picks = fd.getAll("pick").map(String).map((key) => ({ key, type: String(fd.get(`type_${key}`) ?? "") || null, title: String(fd.get(`title_${key}`) ?? "").trim() || null }));
  if (!picks.length) fail("Tick at least one line.");
  const r = await applySync(supabaseAdmin(), { personId: s.person?.id ?? null, name: s.name }, id, picks);
  revalidatePath("/proj/auth"); revalidatePath("/comp/find"); revalidatePath("/home/due"); revalidatePath("/home/tasks");
  redirect(`/proj/auth/sync/${id}?msg=${encodeURIComponent(`${r.created} file(s) opened, ${r.updated} updated`)}`);
}

/** Who may link S.A.M. with the civil aviation portals (read, and prepare our answers): the Compliance Monitoring Manager and his deputy only
 *  (Guillaume 07/12; « DCMM » / « CMM_DEP » reduce to CMM). The former list Settings › Parameters › portal_readers no longer applies. */
export async function mayReadPortals(): Promise<boolean> {
  const s = await getSession(); if (!s) return false;
  return s.roles.some((r) => basePost(r) === "CMM");
}
/** Called by the « Read the portals » button with what the S.A.M. Reader extension read in the person's own session. */
export async function receivePortalReading(payload: { portal: string; label?: string; account?: string | null; lines: unknown[] }[]): Promise<{ ok: boolean; error?: string; id?: string; created?: number; updated?: number; same?: number; info?: number; exceptions?: { kind: string; ref: string; text: string; href: string | null }[] }> {
  const s = await getSession(); if (!s) return { ok: false, error: "Not signed in" };
  if (!(await mayReadPortals())) return { ok: false, error: "Reading the portals is reserved to the Compliance desk." };
  const raw = payload.flatMap((p) => (Array.isArray(p.lines) ? p.lines : [])); const lines = parseLines(raw);
  if (!lines.length) return { ok: false, error: "The portals returned no line." };
  if (lines.some((l) => !s.group && !s.entities.includes(l.entity))) return { ok: false, error: "The portal read belongs to an entity outside your scope." };
  const db = supabaseAdmin(); const read_on = new Date().toISOString().slice(0, 10);
  const { data, error } = await db.from("portal_readings").insert({ read_on, source: payload.map((p) => p.label ?? p.portal).join(", ") + " (S.A.M. Reader)", entities: [...new Set(lines.map((l) => l.entity))], lines: raw, created_by: s.person?.id ?? null }).select("id").single();
  if (error || !data) return { ok: false, error: `Reading not saved: ${error?.message ?? "unknown"}` };
  const id = (data as unknown as { id: string }).id;
  try {
    // FB-158: the tasks the reading creates stay in the Inbox without a card each; the reader gets one card of synthesis
    const { quietTeams } = await import("@/lib/quiet");
    const { result: r } = await quietTeams(() => autoApply(db, { personId: s.person?.id ?? null, name: s.name }, id));
    if (s.person && (r.created || r.updated || r.exceptions.length)) { try { const { ensureConversation, sendCard, readingCard, teamsConfigured } = await import("@/lib/teams");
      if (teamsConfigured()) { const conv = await ensureConversation(db, { id: s.person.id, email: s.email }); if (conv) await sendCard(conv, readingCard(r, `/proj/auth/sync/${id}`), "Portal reading"); } } catch { /* the card is a courtesy: the reading is saved */ } }
    revalidatePath("/proj/auth"); revalidatePath("/comp/find"); revalidatePath("/home/due"); revalidatePath("/home/tasks");
    return { ok: true, id, ...r }; }
  catch (e) { return { ok: false, id, error: (e as Error).message }; }
}

/** 08/12 · « ↑ Prepare on METEOR / TMCAD »: what S.A.M. holds as our answer to an authority finding — the root cause of the last round
 *  (else the draft) and the corrective actions linked to the finding. The S.A.M. Reader fills it on the portal; the person saves / sends there. */
export async function answerForPortal(findingId: string): Promise<{ ok: boolean; error?: string; portal?: string; ref?: string; entity?: string; number?: string; cause?: string; immediate?: string; planText?: string; actions?: { date: string | null; done: boolean; description: string; comments: string }[] }> {
  const s = await getSession(); if (!s) return { ok: false, error: "Not signed in" };
  if (!(await mayReadPortals())) return { ok: false, error: "Linking S.A.M. with the civil aviation portals is reserved to the CMM and his deputy." };
  const db = supabaseAdmin();
  const { data: f } = await db.from("findings").select("id,entity,number,source,authority_ref,draft_root_cause,draft_factors,draft_immediate,answer_root_cause,answer_plan,proof").eq("id", findingId).maybeSingle();
  const F = f as { id: string; entity: string; number: string; source: string; authority_ref: string | null; draft_root_cause: string | null; draft_factors: string | null; draft_immediate: string | null; answer_root_cause: string | null; answer_plan: string | null; proof: string | null } | null;
  if (!F || F.source !== "authority") return { ok: false, error: "Not an authority finding" };
  if (!s.group && !s.entities.includes(F.entity)) return { ok: false, error: "Outside your scope" };
  const ref = (F.authority_ref ?? "").replace(/[^0-9A-Za-z/-]/g, "");
  if (!ref) return { ok: false, error: `${F.number} has no portal reference (the authority's number): read the portal first, or enter it on the finding.` };
  const { data: rs } = await db.from("finding_rounds").select("n,root_cause,factors,immediate,decision").eq("finding_id", F.id).order("n", { ascending: false }).limit(5);
  const R = ((rs ?? []) as { n: number; root_cause: string | null; factors: string | null; immediate: string | null; decision: string | null }[]);
  const r = R.find((x) => x.decision === "accepted") ?? R[0];
  const cause = (F.answer_root_cause ?? "").trim() || [r?.root_cause ?? F.draft_root_cause, r?.factors ?? F.draft_factors].filter((x) => x && x.trim()).join("\n\n").trim();
  const { data: as } = await db.from("safety_actions").select("title,description,due,status,done_at").eq("finding_id", F.id).neq("status", "cancelled").order("due", { ascending: true, nullsFirst: false });
  // 08/12 · the corrective action plan is one text in S.A.M. (as in Centrik); METEOR wants one line per action: « 1. … », « 2. … »,
  // with « mise en œuvre : Oui / Non (dd/mm/yyyy) » when the line says it
  const fromPlan = (F.answer_plan ?? "").trim() ? F.answer_plan!.split(/\n(?=\s*\d+[.)]\s)/).map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = /mise en (?:œ|oe)uvre\s*:?\s*(oui|non)\s*\(?(\d{2})\/(\d{2})\/(\d{4})?/i.exec(t); const d = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
    const body = t.replace(/^\s*\d+[.)]\s*/, ""); const [first, ...rest] = body.split(/\n/);
    return { date: m && m[4] ? `${m[4]}-${m[3]}-${m[2]}` : d ? `${d[3]}-${d[2]}-${d[1]}` : null, done: !!m && /oui/i.test(m[1]), description: first.replace(/\s*[—-]\s*mise en (œ|oe)uvre.*$/i, "").trim(), comments: rest.join("\n").trim() }; }) : null;
  const actions0 = ((as ?? []) as { title: string; description: string | null; due: string | null; status: string; done_at: string | null }[])
    .map((a) => ({ date: (a.done_at ?? a.due ?? null)?.slice(0, 10) ?? null, done: a.status === "done" || !!a.done_at, description: a.title, comments: a.description ?? "" }));
  const actions = fromPlan ?? actions0;
  if (!cause && !actions.length) return { ok: false, error: `${F.number}: no root cause and no corrective action in S.A.M. yet.` };
  const immediate = (r?.immediate ?? F.draft_immediate ?? "").trim();
  return { ok: true, portal: F.entity === "ASJMT" ? "tmcad" : "meteor", ref, entity: F.entity, number: F.number, cause, immediate, actions, planText: (F.answer_plan ?? "").trim() || undefined };
}

/** 08/12 · Compliance › Findings › « ↓ Import from METEOR / TMCAD »: after the reading, every finding of the portal is brought into S.A.M. at
 *  once — the open ones S.A.M. does not hold are opened (text, level, reference, dates as the authority wrote them), the ones the authority has
 *  closed are closed in S.A.M. (or kept as closed history when S.A.M. never held them). Sending our answers back stays one finding at a time. */
export async function importAllFindings(readingId: string): Promise<{ ok: boolean; error?: string; opened: number; closed: number; history: number; failed: string[] }> {
  const s = await getSession(); if (!s) return { ok: false, error: "Not signed in", opened: 0, closed: 0, history: 0, failed: [] };
  if (!(await mayReadPortals())) return { ok: false, error: "Reserved to the CMM and his deputy.", opened: 0, closed: 0, history: 0, failed: [] };
  const db = supabaseAdmin();
  const { data: rd } = await db.from("portal_readings").select("read_on,source,lines").eq("id", readingId).maybeSingle();
  const reading = rd as { read_on: string; source: string | null; lines: unknown } | null; if (!reading) return { ok: false, error: "Reading not found", opened: 0, closed: 0, history: 0, failed: [] };
  const lines0 = parseLines(reading.lines).filter((l) => l.kind === "finding" && (s.group || s.entities.includes(l.entity)));
  // 09/12 (Guillaume) · an observation is opened for internal handling only when notified since the start of the surveillance cycle in force;
  // older ones (« classée / non suivie » for years on METEOR) come as closed history
  const { data: pg } = await db.from("audit_programmes").select("entity,starts_on,ends_on,status,cycle_months").in("entity", [...new Set(lines0.map((l) => l.entity))]);
  const { oversightSince } = await import("@/lib/audit-programme");
  const cycleStart = (e: string) => oversightSince((pg ?? []) as never, e, reading.read_on); // 09/12 · the cycle in force and the one before
  const oldObs = new Set<string>();
  // 09/12 (Guillaume: « on ne veut que ce qu'il y a dans le cycle en cours ») · an observation notified before the cycle in force is not wanted
  // in S.A.M.: not created, and removed if an earlier import brought it (when nobody has worked on it)
  // 09/12 (Guillaume: « écarts et observations : cycle actuel + le dernier cycle ») · anything notified before is not wanted: not created, and
  // removed if an import brought it (unless S.A.M. holds an analysis round on it, e.g. Monday's answers)
  const before = lines0.filter((l) => cycleStart(l.entity) && l.notified && l.notified < cycleStart(l.entity)!);
  for (const l of before) { const { data: ex } = await db.from("findings").select("id,imported_from").eq("entity", l.entity).eq("authority_ref", l.number).limit(1);
    const f = (ex ?? [])[0] as { id: string; imported_from: string | null } | undefined;
    if (f && /^portal reading/.test(f.imported_from ?? "")) { const { data: rr } = await db.from("finding_rounds").select("id").eq("finding_id", f.id).limit(1);
      if (!rr?.length) { await db.from("tasks").delete().eq("ref_id", f.id); await db.from("findings").delete().eq("id", f.id); } } }
  const lines = lines0.filter((l) => !before.includes(l));
  const { nextFindingNumber, syncFindingTasks } = await import("@/lib/findings"); const { fr: frd } = await import("@/lib/dates");
  const authOf = (l: { url: string | null }) => (/meteor|dsac/i.test(`${reading.source} ${l.url ?? ""}`) ? "DSAC" : /tmcad|centrik|totalaoc/i.test(`${reading.source} ${l.url ?? ""}`) ? "TM-CAD" : null);
  const out = { ok: true, opened: 0, closed: 0, history: 0, failed: [] as string[] };
  // where the portal says the answer stands → the authority's decisions in S.A.M. (Civil aviation findings: answer to send / sent / accepted / refused)
  const decisions = (l: { status: string; turn: string | null; level: string | null }): Record<string, string> => {
    const t = l.status.toLowerCase(); if (/obs/i.test(l.level ?? "")) return {};
    if (/pac accept|délai recalé/.test(t)) return { authority_rca: "yes", authority_pac: "yes", authority_proof: "awaiting" };
    if (/mise en oeuvre non satisfaisante|mise en œuvre non satisfaisante/.test(t)) return { authority_rca: "yes", authority_pac: "yes", authority_proof: "no" };
    if (/attente de compl|refus/.test(t)) return { authority_rca: "no", authority_pac: "no" };
    if (/a valider|à valider|responded|submitted|awaiting/.test(t) || l.turn === "authority") return { authority_rca: "awaiting", authority_pac: "awaiting" };
    return {}; };
  const answerOf = (l: { answerRootCause: string | null; answerPlan: string | null; answerProof: string | null; last: string | null; lastOn: string | null }): Record<string, string> => {
    const o: Record<string, string> = {}; if (l.answerRootCause) o.answer_root_cause = l.answerRootCause; if (l.answerPlan) o.answer_plan = l.answerPlan; if (l.answerProof) o.proof = l.answerProof;
    if (l.last) o.portal_exchange = l.last; if (l.lastOn) o.portal_exchange_on = l.lastOn; return o; };
  const now = new Date().toISOString();
  for (const l of lines) {
    const { data: ex } = await db.from("findings").select("id,status").eq("entity", l.entity).eq("authority_ref", l.number).limit(1);
    const f = (ex ?? [])[0] as { id: string; status: string } | undefined;
    const closedNote = oldObs.has(l.key) ? `Observation « ${l.status} » on the portal, notified ${frd(l.notified)}, before the surveillance cycle in force: kept as history, not handled` : `Closed by ${authOf(l) ?? "the authority"} (“${l.status}” read on the portal on ${frd(reading.read_on)})`;
    if (f) {
      if (!l.closed && !["closed", "cancelled"].includes(f.status)) { const d = decisions(l); if (Object.keys(d).length) await db.from("findings").update({ ...d, portal_status: l.status, portal_read_on: reading.read_on }).eq("id", f.id); }
      { const ans = answerOf(l); if (Object.keys(ans).length) await db.from("findings").update(ans).eq("id", f.id); } // the portal's text wins when it has one
      if (l.closed && !["closed", "cancelled"].includes(f.status)) {
        const patch = { status: "closed", closed_at: now, closed_by: s.person?.id ?? null, closed_note: closedNote, effective_closed_on: reading.read_on, portal_status: l.status, portal_read_on: reading.read_on, updated_at: now };
        const { data, error } = await db.from("findings").update(patch).eq("id", f.id).select("*").single();
        if (error || !data) { out.failed.push(`${l.number}: ${error?.message ?? "not closed"}`); continue; }
        await syncFindingTasks(db, data as never); out.closed++;
        await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: l.entity, object_type: "finding", object_id: f.id, action: "finding_close", after: { ...patch, via: "portal_import_all", reading: readingId } });
      }
      continue;
    }
    const lv = /obs/i.test(l.level ?? "") ? "obs" : (/([12])/.exec(l.level ?? "") ?? [])[1] ?? "2";
    const row = { entity: l.entity, number: await nextFindingNumber(db, l.entity), source: "authority", authority: authOf(l), authority_ref: l.number, audit_ref: l.origin, level: lv, requirement: l.requirement, title: (l.title || l.number).slice(0, 300), description: l.description,
      owner_role: "CMM", notified: l.notified ?? reading.read_on, due: l.due, status: l.closed ? "closed" : "open", ...(l.closed ? {} : decisions(l)), ...answerOf(l), portal_status: l.status, portal_read_on: reading.read_on, imported_from: `portal reading ${reading.read_on}`, created_by: s.person?.id ?? null,
      ...(l.closed ? { closed_at: now, closed_by: s.person?.id ?? null, closed_note: closedNote, effective_closed_on: reading.read_on } : {}) };
    const { data, error } = await db.from("findings").insert(row).select("*").single();
    if (error || !data) { out.failed.push(`${l.number}: ${error?.message ?? "not created"}`); continue; }
    if (!l.closed) await syncFindingTasks(db, data as never);
    if (l.closed) out.history++; else out.opened++;
    await db.from("audit_log").insert({ actor: s.person?.id ?? null, entity: l.entity, object_type: "finding", object_id: (data as { id: string }).id, action: "finding_created", after: { ...row, via: "portal_import_all", reading: readingId } });
  }
  revalidatePath("/comp/find"); revalidatePath("/home/tasks");
  return out;
}
