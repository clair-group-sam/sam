"use server";
import { fail } from "@/lib/fail";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { officialTextsFor, ruleCodesIn } from "@/lib/regulation-items";
import { headers } from "next/headers";
import { sendUpdateNotice } from "@/lib/notice";
import { expectedReturn, type ReturnKind } from "@/lib/revisions";
import { ENT } from "@/lib/nav";
import { getSession } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { htmlToText } from "@/lib/wm-import";
import { structureHtml, type Manual, type Revision, type Section } from "@/lib/docs";
import { TRANSITIONS, isCmm, nextRev, ownsManual, UNDER_REVIEW, EDITING } from "@/lib/revisions";
import { frozenRefs, openDraft } from "@/lib/revisions-server";
import { callClaude, draftSummary, parseJsonBlock, userPromptFor, type AiAgent } from "@/lib/ai";
import { stripHtml } from "@/lib/docs";
import { blockOf, parentOf, renumber, type Ch } from "@/lib/chapters";
import { randomUUID } from "crypto";
import { currentSnapshot } from "@/lib/np";
import { followRevision } from "@/lib/authority";

async function guard(revisionId: string) {
  const s = await getSession();
  if (!s) fail("Not signed in");
  const db = supabaseAdmin();
  const { data: r } = await db.from("revisions").select("*").eq("id", revisionId).maybeSingle();
  if (!r) fail("Revision not found");
  const rev = r as Revision;
  const { data: m } = await db.from("manuals").select("*").eq("id", rev.manual_id).maybeSingle();
  const manual = m as Manual;
  if (!s.group && !s.entities.includes(manual.entity)) fail("Out of scope");
  const may = isCmm(s) || ownsManual(s, manual.owner_role);
  return { s, db, rev, manual, may };
}
async function audit(db: ReturnType<typeof supabaseAdmin>, actor: string | null, entity: string, objectId: string, action: string, after: unknown) {
  await db.from("audit_log").insert({ actor, entity, object_type: "revision", object_id: objectId, action, after });
}

/** Rev N+1 as a draft. Based on the revision under review when there is one (parallel revisions), else on the published one. */
export async function startRevision(formData: FormData) {
  const fromId = String(formData.get("from_revision") ?? "");
  const { s, db, manual, may } = await guard(fromId);
  if (!may) fail("Only the owner NP or Compliance can start a revision");
  const d = await openDraft(db, manual.id, { personId: s.person?.id ?? null, name: s.name });
  if (!d) fail("No revision to start from");
  revalidatePath(`/docs/manual/${manual.id}`); revalidatePath("/docs/drafts");
  redirect(`/docs/editor/${d.id}`);
}

/** FB-167 · a draft started by mistake, or no longer wanted, is abandoned from the editor: the working copy and its chapters are
 *  removed, the published revision stays as it is. Only a draft, never the first issue of a manual, never a revision a CAA
 *  application or another draft rests on. Written in the audit log. */
export async function abandonRevision(formData: FormData) {
  const { s, db, rev, manual, may } = await guard(String(formData.get("revision_id") ?? ""));
  if (!may) fail("Only the owner NP or Compliance can abandon a draft");
  if (rev.step !== "draft") fail("Only a draft can be abandoned: this revision is already in its approval circuit");
  if (formData.get("confirm") !== "on") fail("Tick the confirmation to abandon the draft");
  const [{ count: others }, { count: files }, { count: based }] = await Promise.all([
    db.from("revisions").select("id", { count: "exact", head: true }).eq("manual_id", manual.id).neq("id", rev.id),
    db.from("authority_files").select("id", { count: "exact", head: true }).eq("revision_id", rev.id),
    db.from("revisions").select("id", { count: "exact", head: true }).eq("based_on", rev.id),
  ]);
  if (!others) fail("This is the first issue of the manual: there is no published revision to go back to");
  if (files) fail("A CAA application is attached to this revision: detach or close it first");
  if (based) fail("Another draft is based on this revision: it cannot be abandoned");
  const { error } = await db.from("revisions").delete().eq("id", rev.id);
  if (error) fail(`The draft could not be removed: something still refers to it (${error.message.slice(0, 160)})`);
  await audit(db, s.person?.id ?? null, manual.entity, rev.id, "revision_abandoned", { manual: manual.code, rev: rev.rev, by: s.name });
  revalidatePath(`/docs/manual/${manual.id}`); revalidatePath("/docs/drafts"); revalidatePath("/docs/lib"); revalidatePath("/docs/mine");
  redirect(`/docs/manual/${manual.id}`);
}

/** Takes the approved text for a conflicting chapter (base wins), or keeps own text (conflict cleared). */
export async function resolveConflict(formData: FormData) {
  const revisionId = String(formData.get("revision_id") ?? ""); const sectionId = String(formData.get("section_id") ?? ""); const choice = String(formData.get("choice") ?? "");
  const { s, db, rev, may } = await guard(revisionId);
  if (!may || rev.step !== "draft") return;
  const { data: cur } = await db.from("revision_sections").select("id,ref,ord,body,conflict").eq("id", sectionId).eq("revision_id", rev.id).maybeSingle();
  if (!cur?.conflict) return;
  const c = cur as Section & { conflict: { base_html: string } };
  if (choice === "base") {
    const st = structureHtml(c.conflict.base_html, `s${c.ord}`, c.ref);
    await db.from("revision_sections").update({ body: { ...c.body, html: st.html, headings: st.headings, structured: true, text: htmlToText(st.html), base_html: c.conflict.base_html, base_norm: null }, changed: false, conflict: null, updated_at: new Date().toISOString(), updated_by: s.person?.id ?? null }).eq("id", c.id);
  } else {
    await db.from("revision_sections").update({ conflict: null, body: { ...c.body, base_html: c.conflict.base_html, base_norm: null }, changed: true }).eq("id", c.id);
  }
  revalidatePath(`/docs/editor/${rev.id}`);
}

/** Saves a chapter. `baseNorm` is the editor's own rendering of the untouched chapter, sent on first open, so that a save without change is not flagged. */
export async function saveSection(input: { revisionId: string; sectionId: string; html: string; title?: string; baseNorm?: string }): Promise<{ ok: boolean; changed?: boolean; error?: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(input.revisionId);
    if (!may || rev.step !== "draft") return { ok: false, error: "This revision is not editable (draft only)." };
    const fz = await frozenRefs(db, rev as Revision & { based_on?: string | null });
    const { data: cur } = await db.from("revision_sections").select("id,ord,ref,title,body").eq("id", input.sectionId).eq("revision_id", rev.id).maybeSingle();
    if (!cur) return { ok: false, error: "Chapter not found" };
    const c = cur as Section & { body: Section["body"] & { base_norm?: string | null; base_html?: string } };
    if (fz.refs.has(c.ref)) return { ok: false, error: `Chapter ${c.ref} is frozen: changed in Rev ${fz.baseRev}, under review. It unlocks when Rev ${fz.baseRev} is published.` };
    const baseNorm = c.body.base_norm ?? input.baseNorm ?? null;
    const norm = (h: string) => h.replace(/\s+/g, " ").trim();
    const changed = baseNorm !== null ? norm(input.html) !== norm(baseNorm) : norm(input.html) !== norm(c.body.base_html ?? "");
    const st = structureHtml(input.html, `s${c.ord}`, c.ref);
    const body = { ...c.body, html: st.html, headings: st.headings, structured: true, text: htmlToText(st.html), base_norm: baseNorm };
    const { error } = await db.from("revision_sections").update({ body, changed, title: input.title ?? c.title, updated_at: new Date().toISOString(), updated_by: s.person?.id ?? null }).eq("id", c.id);
    if (error) return { ok: false, error: error.message };
    revalidatePath(`/docs/editor/${rev.id}`); revalidatePath(`/docs/manual/${manual.id}`);
    return { ok: true, changed };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function saveSummary(formData: FormData) {
  const revisionId = String(formData.get("revision_id") ?? "");
  const { db, rev, may } = await guard(revisionId);
  if (!may) return;
  const patch: Record<string, unknown> = { summary: String(formData.get("summary") ?? "") };
  if (formData.has("authority_ref")) patch.authority_ref = String(formData.get("authority_ref") ?? "") || null;
  await db.from("revisions").update(patch).eq("id", rev.id);
  revalidatePath(`/docs/editor/${rev.id}`);
}

/** DOC-09 step change, checked against the transition table and the caller's role. */
export async function moveStep(formData: FormData) {
  const revisionId = String(formData.get("revision_id") ?? "");
  const to = String(formData.get("to") ?? "");
  const note = String(formData.get("note") ?? "");
  const { s, db, rev, manual } = await guard(revisionId);
  const t = TRANSITIONS.find((x) => x.from === rev.step && x.to === to);
  if (!t) fail("Transition not allowed");
  const internal = !!(manual as Manual & { internal?: boolean }).internal;
  if (t.from === "draft" && t.to === "published") {
    if (!internal) fail("A regulated manual goes through NP and Compliance approval.");
    // S12-08 (Guillaume 11/12) · an internal document may be published without S.A.M.'s review: the tick of the author is the decision
  }
  const cmm = isCmm(s), owner = ownsManual(s, manual.owner_role);
  if (!(t.by === "cmm" ? cmm : t.by === "owner" ? owner : owner || cmm)) fail("Not allowed for your role");
  if (to === "approved_np") {
    const { count } = await db.from("revision_sections").select("id", { count: "exact", head: true }).eq("revision_id", rev.id).not("conflict", "is", null);
    if (count) fail(`${count} chapter(s) in conflict must be resolved before submitting.`);
  }
  const r2 = rev as Revision & { return_kind?: string | null; return_pdf_path?: string | null };
  if (to === "published" && rev.step === "with_civil_aviation") {
    const kind = (r2.return_kind ?? expectedReturn(manual.entity, manual.code, rev.authority_route)) as ReturnKind;
    if (kind !== "none" && !r2.return_pdf_path) fail("The authority's return must be integrated before publication (DOC-03).");
  }
  const patch: Record<string, unknown> = { step: to, step_changed_at: new Date().toISOString(), step_changed_by: s.person?.id ?? null };
  if (to === "approved_np") patch.submitted_at = new Date().toISOString();
  if (to === "published") patch.published_at = new Date().toISOString().slice(0, 10);
  await db.from("revisions").update(patch).eq("id", rev.id);
  if (to === "with_civil_aviation" || rev.step === "with_civil_aviation") {
    await db.from("authority_rounds").insert({ revision_id: rev.id, at: new Date().toISOString().slice(0, 10), direction: to === "with_civil_aviation" ? "sent" : "received", who: s.name, note: note || (to === "with_civil_aviation" ? "Application / notification sent" : `Return integrated → ${to}`) });
  }
  if (to === "published") {
    await rebaseDependants(db, rev.id, rev.rev);
    // DOC-04: the update notice is created only after publication
    const h = await headers();
    const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
    const { data: ch } = await db.from("revision_sections").select("ref,title").eq("revision_id", rev.id).eq("changed", true).order("ord");
    const { data: fresh } = await db.from("revisions").select("*").eq("id", rev.id).maybeSingle();
    const n = await sendUpdateNotice(db, { manual, rev: (fresh ?? rev) as Revision, origin, senderId: s.person?.id ?? null, changed: (ch ?? []) as { ref: string; title: string | null }[] });
    await audit(db, s.person?.id ?? null, manual.entity, rev.id, "update_notice", { recipients: n.recipients, emailed: n.emailed, email: n.emailStatus });
  }
  await audit(db, s.person?.id ?? null, manual.entity, rev.id, `step_${to}`, { code: manual.code, rev: rev.rev, from: rev.step, note });
  // PRJ-01: the CAA application of the revision follows (opened when the revision leaves for the authority, closed out at publication)
  if (to === "with_civil_aviation" || to === "published") { await followRevision(db, { name: s.name, personId: s.person?.id ?? null }, rev, manual, to); revalidatePath("/proj/auth"); revalidatePath("/home/tasks"); }
  revalidatePath(`/docs/editor/${rev.id}`); revalidatePath(`/docs/manual/${manual.id}`); revalidatePath("/docs/drafts"); revalidatePath("/docs/lib");
  if (to === "published" || to === "repository") redirect(`/docs/manual/${manual.id}?rev=${rev.id}`);
}

/** On publication: later drafts based on this revision receive its final text for the chapters it changed (or a conflict when they changed it too). */
async function rebaseDependants(db: ReturnType<typeof supabaseAdmin>, baseId: string, baseRev: string) {
  const { data: deps } = await db.from("revisions").select("id").eq("based_on", baseId).not("step", "in", "(published,repository)");
  if (!deps?.length) return;
  const { data: changedBase } = await db.from("revision_sections").select("ref,ord,title,body").eq("revision_id", baseId).eq("changed", true);
  const bases = (changedBase ?? []) as Section[];
  for (const d of deps as { id: string }[]) {
    for (const b of bases) {
      const { data: tgt } = await db.from("revision_sections").select("id,changed,body").eq("revision_id", d.id).eq("ref", b.ref).maybeSingle();
      if (!tgt) { await db.from("revision_sections").insert({ revision_id: d.id, ord: b.ord, ref: b.ref, title: b.title, changed: false, body: { ...b.body, base_norm: null, base_html: b.body.html ?? "" } }); continue; }
      const t = tgt as { id: string; changed: boolean; body: Section["body"] };
      if (t.changed) await db.from("revision_sections").update({ conflict: { base_html: b.body.html ?? "", base_rev: baseRev, at: new Date().toISOString() } }).eq("id", t.id);
      else await db.from("revision_sections").update({ title: b.title, changed: false, body: { ...b.body, base_norm: null, base_html: b.body.html ?? "" } }).eq("id", t.id);
    }
  }
}

/** Cancel changes on a chapter: back to the text of the base revision, "changed" cleared. */
export async function revertSection(input: { revisionId: string; sectionId: string }): Promise<{ ok: boolean; html?: string; error?: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(input.revisionId);
    if (!may || rev.step !== "draft") return { ok: false, error: "Draft only." };
    const { data: cur } = await db.from("revision_sections").select("id,ord,ref,body").eq("id", input.sectionId).eq("revision_id", rev.id).maybeSingle();
    if (!cur) return { ok: false, error: "Chapter not found" };
    const c = cur as Section & { body: Section["body"] & { base_html?: string } };
    const baseHtml = c.body.base_html ?? "";
    const st = structureHtml(baseHtml, `s${c.ord}`, c.ref);
    const { error } = await db.from("revision_sections").update({ body: { ...c.body, html: st.html, headings: st.headings, structured: true, text: htmlToText(st.html), base_norm: null }, changed: false, updated_at: new Date().toISOString(), updated_by: s.person?.id ?? null }).eq("id", c.id);
    if (error) return { ok: false, error: error.message };
    revalidatePath(`/docs/editor/${rev.id}`); revalidatePath(`/docs/manual/${manual.id}`);
    return { ok: true, html: st.html };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** Draft with AI: a proposal for ONE chapter, never written to the document by itself (the author inserts, edits or discards). */
export async function aiPropose(input: { revisionId: string; sectionId: string; agent: AiAgent; request: string; currentHtml: string }): Promise<{ ok: true; html: string; notes: { where: string; change: string; why: string }[]; model: string } | { ok: false; error: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(input.revisionId);
    if (!may || rev.step !== "draft") return { ok: false, error: "Draft only." };
    const { data: cur } = await db.from("revision_sections").select("id,ref,title").eq("id", input.sectionId).eq("revision_id", rev.id).maybeSingle();
    if (!cur) return { ok: false, error: "Chapter not found" };
    const { data: others } = await db.from("revision_sections").select("ref,title").eq("revision_id", rev.id).order("ord");
    const html = input.currentHtml.slice(0, 120_000);
    if (stripHtml(html).length > 60_000) return { ok: false, error: "This chapter is too long for a single proposal — split it or ask for a specific sub-chapter." };
    // FB-050 · Check / Explain read the official text of the rules cited (request + chapter), from the EARs loaded in S.A.M.
    let officialTexts = "";
    if (input.agent === "check" || input.agent === "explain") {
      const codes = ruleCodesIn(`${input.request}\n${stripHtml(html)}`);
      officialTexts = await officialTextsFor(db, manual.entity, codes).catch(() => "");
    }
    const user = userPromptFor(input.agent, { manual: manual.title, entity: manual.entity, chapterRef: cur.ref as string, chapterTitle: (cur.title as string) ?? "", chapterHtml: html, neighbours: ((others ?? []) as { ref: string; title: string | null }[]).map((o) => `${o.ref} ${o.title ?? ""}`).slice(0, 80), request: input.request, officialTexts });
    const { text, model } = await callClaude({ agent: input.agent, personId: s.person?.id ?? null, entity: manual.entity, user, maxTokens: 12000 });
    const readOnly = input.agent === "check" || input.agent === "explain"; // FB-069 · these two never change the chapter: no html back, so a long chapter no longer overflows the answer
    const parsed = parseJsonBlock(text, { allowEmptyHtml: readOnly });
    return { ok: true, html: readOnly ? html : parsed.html, notes: parsed.notes, model };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** DOC-03 · the authority's return: original PDF + the pages kept in the manual (approval / signature page, stamped LEP). */
export async function recordReturn(input: { revisionId: string; kind: ReturnKind; pdfPath: string; pages: { path: string; role: "approval" | "lep" | "signature"; page: number }[]; receivedAt: string }): Promise<{ ok: boolean; error?: string }> {
  try {
    const { s, db, rev, manual } = await guard(input.revisionId);
    if (!isCmm(s)) return { ok: false, error: "Compliance only (DOC-06)." };
    if (rev.step !== "with_civil_aviation") return { ok: false, error: "The revision is not with the authority." };
    const prefix = `${manual.entity}/`;
    if (!input.pdfPath.startsWith(prefix) || input.pages.some((p) => !p.path.startsWith(prefix))) return { ok: false, error: "Unexpected file location." };
    await db.from("revisions").update({ return_kind: input.kind, return_pdf_path: input.pdfPath, return_pages: input.pages, return_received_at: input.receivedAt || new Date().toISOString().slice(0, 10), return_by: s.person?.id ?? null }).eq("id", rev.id);
    await db.from("authority_rounds").insert({ revision_id: rev.id, at: input.receivedAt || new Date().toISOString().slice(0, 10), direction: "received", who: s.name, note: `Authority return integrated: ${input.pages.length} page(s) kept in the manual` });
    await audit(db, s.person?.id ?? null, manual.entity, rev.id, "authority_return", { kind: input.kind, pages: input.pages.length, received: input.receivedAt });
    revalidatePath(`/docs/editor/${rev.id}`);
    return { ok: true };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
export async function clearReturn(formData: FormData) {
  const { s, db, rev, manual } = await guard(String(formData.get("revision_id") ?? ""));
  if (!isCmm(s) || rev.step !== "with_civil_aviation") return;
  await db.from("revisions").update({ return_pdf_path: null, return_pages: null, return_received_at: null }).eq("id", rev.id);
  await audit(db, s.person?.id ?? null, manual.entity, rev.id, "authority_return_removed", {});
  revalidatePath(`/docs/editor/${rev.id}`);
}
export async function setReturnKind(formData: FormData) {
  const { s, db, rev } = await guard(String(formData.get("revision_id") ?? ""));
  if (!isCmm(s)) return;
  await db.from("revisions").update({ return_kind: String(formData.get("kind") ?? "none") }).eq("id", rev.id);
  revalidatePath(`/docs/editor/${rev.id}`);
}

/** DOC-06 · proposal for the authority route, from the changed chapters and the manual's own amendment procedure. Compliance decides. */
export type RouteProposal = { route: "notification" | "approval"; confidence: "high" | "medium" | "low"; reasons: { chapter: string; change: string; rule: string }[]; summary: string; at?: string; model?: string };
export async function proposeRoute(input: { revisionId: string }): Promise<{ ok: true; proposal: RouteProposal } | { ok: false; error: string }> {
  try {
    const { s, db, rev, manual } = await guard(input.revisionId);
    if (!isCmm(s)) return { ok: false, error: "Compliance only (DOC-06)." };
    const { data: ch } = await db.from("revision_sections").select("ref,title,body").eq("revision_id", rev.id).eq("changed", true).order("ord");
    const changed = (ch ?? []) as Section[];
    if (!changed.length) return { ok: false, error: "No chapter has been changed in this revision." };
    const baseId = (rev as Revision & { based_on?: string | null }).based_on;
    const baseMap = new Map<string, string>();
    if (baseId) {
      const { data: b } = await db.from("revision_sections").select("ref,body").eq("revision_id", baseId).in("ref", changed.map((c) => c.ref));
      for (const x of (b ?? []) as Section[]) baseMap.set(x.ref, stripHtml(x.body.html ?? x.body.text ?? ""));
    }
    const { data: all } = await db.from("revision_sections").select("ref,title,body").eq("revision_id", rev.id).order("ord");
    const procedure = ((all ?? []) as Section[]).filter((x) => /amend|modif|change|approbation|approval|notif/i.test(x.title ?? "")).map((x) => `### ${x.ref} ${x.title}\n${stripHtml(x.body.html ?? "").slice(0, 6000)}`).join("\n\n").slice(0, 14000);
    const blocks = changed.slice(0, 25).map((c) => `### ${c.ref} ${c.title ?? ""}\nBEFORE:\n${(baseMap.get(c.ref) ?? "(not available)").slice(0, 3500)}\nAFTER:\n${stripHtml(c.body.html ?? "").slice(0, 3500)}`).join("\n\n");
    const ent = ENT[manual.entity];
    const system = `You assist the Compliance Monitoring Manager of an aviation organisation. For a revision of a regulatory manual you propose whether the authority must APPROVE it before publication or only be NOTIFIED (every revision is at least notified: there is no third option). Base yourself on (1) the manual's own amendment procedure quoted below, which prevails, then (2) the applicable EASA rules for this organisation (Part-CAO: CAO.A.015 / CAO.A.025 changes; Part-CAMO: CAMO.A.130 and the CAME indirect approval procedure; AOC: ORO.GEN.130 and ORO.GEN.200; ATO: ORA.GEN.130). Typical approval items: name, location, accountable manager and nominated persons, scope / ratings, facilities, the change procedure itself. Editorial, typographical or purely internal procedural changes are a notification unless the procedure says otherwise. Never invent references; when unsure, say so and lower the confidence. Answer ONLY with JSON: {"route":"approval|notification","confidence":"high|medium|low","summary":"one or two sentences","reasons":[{"chapter":"ref","change":"what changed","rule":"procedure paragraph or rule that applies"}]}`;
    const user = `Organisation: ${ent?.name ?? manual.entity} (${ent?.qual ?? ""}), authority ${ent?.auth ?? ""}. Manual: ${manual.code} — ${manual.title}, Issue ${rev.issue} Rev ${rev.rev}.\nRevision summary by the author: ${rev.summary ?? "(none)"}\n\nAMENDMENT PROCEDURE OF THE MANUAL:\n${procedure || "(no amendment chapter found)"}\n\nCHANGED CHAPTERS:\n${blocks}`;
    const { text, model } = await callClaude({ agent: "route", personId: s.person?.id ?? null, entity: manual.entity, system, user, maxTokens: 2500 });
    const m = /\{[\s\S]*\}/.exec(text);
    if (!m) return { ok: false, error: "No proposal returned." };
    const proposal = { ...(JSON.parse(m[0]) as RouteProposal), at: new Date().toISOString(), model };
    if (!["approval", "notification"].includes(proposal.route)) return { ok: false, error: "Unexpected proposal." };
    await db.from("revisions").update({ route_proposal: proposal }).eq("id", rev.id);
    revalidatePath(`/docs/editor/${rev.id}`);
    return { ok: true, proposal };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
/** Compliance's decision on the route (DOC-06). The journal records the person who decided. */
export async function decideRoute(formData: FormData) {
  const { s, db, rev, manual } = await guard(String(formData.get("revision_id") ?? ""));
  if (!isCmm(s)) return;
  const route = String(formData.get("route") ?? "");
  if (!["approval", "notification"].includes(route)) return;
  await db.from("revisions").update({ authority_route: route, return_kind: expectedReturn(manual.entity, manual.code, route) }).eq("id", rev.id);
  await audit(db, s.person?.id ?? null, manual.entity, rev.id, "authority_route", { route });
  revalidatePath(`/docs/editor/${rev.id}`);
}

/** Internal documents: review of the whole revision before its author publishes it. Comments may be used or ignored; not part of the document journal. */
export type ReviewComment = { chapter: string; severity: "major" | "minor" | "suggestion"; comment: string; proposal?: string };
export type Review = { at: string; model: string; summary: string; comments: ReviewComment[] };
export async function reviewRevision(input: { revisionId: string }): Promise<{ ok: true; review: Review } | { ok: false; error: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(input.revisionId);
    if (!may) return { ok: false, error: "Owner or Compliance only." };
    const { data: secs } = await db.from("revision_sections").select("ref,title,body,changed").eq("revision_id", rev.id).order("ord");
    const all = (secs ?? []) as Section[];
    const focus = all.some((x) => x.changed) && (rev as Revision & { based_on?: string | null }).based_on ? all.filter((x) => x.changed) : all;
    let budget = 90_000;
    const blocks: string[] = [];
    for (const x of focus) { const t = stripHtml(x.body.html ?? x.body.text ?? "").slice(0, 12_000); if (budget - t.length < 0) break; budget -= t.length; blocks.push(`### ${x.ref} ${x.title ?? ""}\n${t || "(empty)"}`); }
    const system = `You review an internal document of an aviation group (policies, procedures, guides) before its author publishes it. Check: clarity and completeness, internal consistency (posts, delays, amounts, cross-references), contradictions, missing responsibilities or steps, wording that could be misread, spelling. Be concrete and brief; no praise. Write the comments in the document's language. Answer ONLY with JSON: {"summary":"two sentences","comments":[{"chapter":"ref","severity":"major|minor|suggestion","comment":"the issue","proposal":"suggested wording or fix"}]} — at most 25 comments, most important first.`;
    const user = `Document: ${manual.code} — ${manual.title} (${manual.entity}), Issue ${rev.issue} Rev ${rev.rev}.\nAuthor's summary: ${rev.summary || "(none)"}\nChapters in the document: ${all.map((x) => `${x.ref} ${x.title ?? ""}`).join(", ").slice(0, 3000)}\n\nTEXT TO REVIEW:\n${blocks.join("\n\n")}`;
    const { text, model } = await callClaude({ agent: "check", personId: s.person?.id ?? null, entity: manual.entity, system, user, maxTokens: 4000 });
    const m = /\{[\s\S]*\}/.exec(text);
    if (!m) return { ok: false, error: "No review returned." };
    const j = JSON.parse(m[0]) as { summary?: string; comments?: ReviewComment[] };
    const review: Review = { at: new Date().toISOString(), model, summary: j.summary ?? "", comments: (j.comments ?? []).slice(0, 25) };
    await db.from("revisions").update({ review }).eq("id", rev.id);
    revalidatePath(`/docs/editor/${rev.id}`);
    return { ok: true, review };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

// ── Chapter tools (draft only): add after / add sub-chapter / move / delete / restore, then automatic renumbering ──
type Row = Ch & { title: string | null; changed: boolean; base_ref: string | null; deleted_at: string | null; revision_id: string };
async function structure(revisionId: string, op: (list: Row[], db: ReturnType<typeof supabaseAdmin>) => Promise<string | void>): Promise<{ ok: boolean; error?: string; focus?: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(revisionId);
    if (!may) return { ok: false, error: "Owner or Compliance only." };
    if (rev.step !== "draft") return { ok: false, error: "Chapters can only be changed in a draft." };
    const { data } = await db.from("revision_sections").select("id,ord,ref,title,changed,base_ref,deleted_at,revision_id").eq("revision_id", rev.id).order("ord");
    const list = ((data ?? []) as Row[]).map((x) => ({ ...x, deleted: !!x.deleted_at }));
    const focus = (await op(list, db)) ?? undefined;
    const { data: again } = await db.from("revision_sections").select("id,ord,ref,title,changed,base_ref,deleted_at,revision_id").eq("revision_id", rev.id).order("ord");
    const now = ((again ?? []) as Row[]).map((x) => ({ ...x, deleted: !!x.deleted_at }));
    const refs = renumber(now);
    const upd = now.map((x, i) => {
      const ref = refs.get(x.id) ?? x.ref;
      const changed = x.changed || !x.base_ref || (!x.deleted && ref !== x.base_ref);
      return { id: x.id, revision_id: x.revision_id, ord: i + 1, ref, changed };
    }).filter((u, i) => u.ord !== now[i].ord || u.ref !== now[i].ref || u.changed !== now[i].changed);
    if (upd.length) { const { error } = await db.from("revision_sections").upsert(upd, { onConflict: "id" }); if (error) return { ok: false, error: error.message }; }
    await audit(db, s.person?.id ?? null, manual.entity, rev.id, "chapters_restructured", { code: manual.code, rev: rev.rev, renumbered: upd.filter((u) => now.find((x) => x.id === u.id)?.ref !== u.ref).length });
    revalidatePath(`/docs/editor/${rev.id}`);
    const f = focus ? now.find((x) => x.id === focus) : null;
    return { ok: true, focus: f ? refs.get(f.id) ?? f.ref : undefined };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
async function shiftOrds(db: ReturnType<typeof supabaseAdmin>, list: Row[], fromIndex: number, by: number) {
  // contiguous order with a gap of `by` places at fromIndex
  const rows = list.map((x, k) => ({ id: x.id, revision_id: x.revision_id, ord: k < fromIndex ? k + 1 : k + 1 + by, ref: x.ref }));
  if (rows.length) await db.from("revision_sections").upsert(rows, { onConflict: "id" });
}
export async function addChapter(input: { revisionId: string; sectionId: string; mode: "after" | "child"; title: string }) {
  return structure(input.revisionId, async (list, db) => {
    const i = list.findIndex((x) => x.id === input.sectionId);
    if (i < 0) fail("Chapter not found");
    const [, end] = blockOf(list, i);
    const ref = input.mode === "child" ? `${list[i].ref}.9999` : (parentOf(list[i].ref) ? `${parentOf(list[i].ref)}.9999` : "9999");
    await shiftOrds(db, list, end, 1);
    const id = randomUUID();
    const { error } = await db.from("revision_sections").insert({ id, revision_id: input.revisionId, ord: end + 1, ref, title: input.title.trim() || "New chapter", changed: true, base_ref: null, body: { html: "<p></p>", text: "", headings: [], structured: true, base_html: "", base_norm: null, uid: randomUUID() } });
    if (error) fail(error.message);
    return id;
  });
}
export async function moveChapter(input: { revisionId: string; sectionId: string; dir: "up" | "down" }) {
  return structure(input.revisionId, async (list, db) => {
    const i = list.findIndex((x) => x.id === input.sectionId);
    if (i < 0) fail("Chapter not found");
    const [a, b] = blockOf(list, i);
    const p = parentOf(list[i].ref);
    const sib = (k: number) => !list[k].deleted && parentOf(list[k].ref) === p && list[k].ref.split(".").length === list[i].ref.split(".").length;
    let order: Row[];
    if (input.dir === "up") {
      let k = a - 1; while (k >= 0 && !sib(k)) k--;
      if (k < 0) fail("Already the first chapter at this level.");
      order = [...list.slice(0, k), ...list.slice(a, b), ...list.slice(k, a), ...list.slice(b)];
    } else {
      let k = b; while (k < list.length && !sib(k)) k++;
      if (k >= list.length) fail("Already the last chapter at this level.");
      const [, kb] = blockOf(list, k);
      order = [...list.slice(0, a), ...list.slice(b, kb), ...list.slice(a, b), ...list.slice(kb)];
    }
    await db.from("revision_sections").upsert(order.map((x, n) => ({ id: x.id, revision_id: x.revision_id, ord: n + 1, ref: x.ref })), { onConflict: "id" });
    return input.sectionId;
  });
}
/** A chapter of the base revision is kept as "deleted in this revision"; a chapter created in this draft is removed. Sub-chapters follow. */
export async function deleteChapter(input: { revisionId: string; sectionId: string }) {
  return structure(input.revisionId, async (list, db) => {
    const i = list.findIndex((x) => x.id === input.sectionId);
    if (i < 0) fail("Chapter not found");
    if (list.filter((x) => !x.deleted).length <= 1) fail("A manual keeps at least one chapter.");
    const [a, b] = blockOf(list, i);
    for (const x of list.slice(a, b)) {
      if (x.base_ref) await db.from("revision_sections").update({ deleted_at: new Date().toISOString(), changed: true }).eq("id", x.id);
      else await db.from("revision_sections").delete().eq("id", x.id);
    }
    const next = list.slice(b).find((x) => !x.deleted) ?? list.slice(0, a).reverse().find((x) => !x.deleted);
    return next?.id;
  });
}
export async function restoreChapter(input: { revisionId: string; sectionId: string }) {
  return structure(input.revisionId, async (list, db) => {
    const x = list.find((y) => y.id === input.sectionId);
    if (!x) fail("Chapter not found");
    await db.from("revision_sections").update({ deleted_at: null }).eq("id", x.id);
    return x.id;
  });
}

/** Images inserted by the author: stored with the manual, served through S.A.M. (scope check). */
export async function uploadImage(input: { revisionId: string; name: string; type: string; b64: string }): Promise<{ ok: boolean; src?: string; error?: string }> {
  try {
    const { db, rev, manual, may } = await guard(input.revisionId);
    if (!may || rev.step !== "draft") return { ok: false, error: "Draft only." };
    if (!/^image\/(png|jpe?g|gif|webp|svg\+xml)$/.test(input.type)) return { ok: false, error: "PNG, JPG, GIF, WebP or SVG only." };
    const bin = Buffer.from(input.b64, "base64");
    if (bin.length > 8 * 1024 * 1024) return { ok: false, error: "Image larger than 8 MB." };
    const ext = input.type.includes("png") ? "png" : input.type.includes("gif") ? "gif" : input.type.includes("webp") ? "webp" : input.type.includes("svg") ? "svg" : "jpg";
    const path = `${manual.entity}/${manual.code}/${rev.rev}/img-${Date.now()}.${ext}`;
    const { error } = await db.storage.from("manuals").upload(path, bin, { contentType: input.type, upsert: false });
    if (error) return { ok: false, error: error.message };
    return { ok: true, src: `/api/files/manuals/${path}` };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** Link picker: manuals in the user's scope and the chapters of their current revision (stable chapter ids). */
export async function linkTargets(input: { manualId?: string }): Promise<{ manuals: { id: string; entity: string; code: string; title: string }[]; chapters: { ref: string; title: string | null; uid: string }[] }> {
  const s = await getSession();
  if (!s) return { manuals: [], chapters: [] };
  const db = supabaseAdmin();
  let q = db.from("manuals").select("id,entity,code,title").order("entity").order("code");
  if (!s.group) q = q.in("entity", s.entities);
  const { data: ms } = await q;
  const manuals = (ms ?? []) as { id: string; entity: string; code: string; title: string }[];
  let chapters: { ref: string; title: string | null; uid: string }[] = [];
  if (input.manualId && manuals.some((m) => m.id === input.manualId)) {
    const { data: r } = await db.from("revisions").select("id").eq("manual_id", input.manualId).in("step", ["published", "repository"]).order("published_at", { ascending: false }).limit(1).maybeSingle();
    if (r) { const { data: cs } = await db.from("revision_sections").select("ref,title,uid:body->>uid,deleted_at").eq("revision_id", r.id).order("ord"); chapters = ((cs ?? []) as { ref: string; title: string | null; uid: string; deleted_at: string | null }[]).filter((c) => !c.deleted_at && c.uid).map(({ ref, title, uid }) => ({ ref, title, uid })); }
  }
  return { manuals, chapters };
}

/** Organisation chart block: the chart of the manual's entity as it is now in NP management (snapshot stored in the chapter). */
export async function orgSnapshot(input: { revisionId: string }): Promise<{ ok: true; entity: string; snapshot: string } | { ok: false; error: string }> {
  try {
    const { db, rev, manual, may } = await guard(input.revisionId);
    if (!may || rev.step !== "draft") return { ok: false, error: "Draft only." };
    const snap = await currentSnapshot(db, manual.entity);
    if (!snap.posts.length) return { ok: false, error: `No post defined in NP management for ${manual.entity} yet.` };
    return { ok: true, entity: manual.entity, snapshot: JSON.stringify(snap) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** Regulated manual ↔ internal document: Compliance only, and only while the revision is a draft. */
export async function setManualClass(formData: FormData) {
  const { s, db, rev, manual } = await guard(String(formData.get("revision_id") ?? ""));
  if (!isCmm(s)) fail("Only Compliance can change whether a manual is regulated or internal.");
  if (rev.step !== "draft") fail("This can only be changed while the revision is a draft.");
  const internal = String(formData.get("internal") ?? "") === "1";
  await db.from("manuals").update({ internal }).eq("id", manual.id);
  await db.from("revisions").update({ authority_route: internal ? "none" : null, return_kind: null }).eq("id", rev.id);
  await audit(db, s.person?.id ?? null, manual.entity, rev.id, "manual_class", { code: manual.code, internal });
  revalidatePath(`/docs/editor/${rev.id}`); revalidatePath(`/docs/manual/${manual.id}`); revalidatePath("/docs/lib");
}

/** FND-02 · an expected manual change (from a finding) is included in this draft, deferred to a later revision, or taken out of the draft. Always the author's choice. */
export async function decideFindingChange(formData: FormData) {
  const s = await getSession(); if (!s) redirect("/login");
  const revisionId = String(formData.get("rev") ?? ""), changeId = String(formData.get("change") ?? ""), what = String(formData.get("what") ?? "");
  const db = supabaseAdmin();
  const { data: rev } = await db.from("revisions").select("id,manual_id,step").eq("id", revisionId).maybeSingle();
  if (!rev || (rev as { step: string }).step !== "draft") fail("The draft is not editable.");
  const patch = what === "include" ? { status: "included", revision_id: revisionId } : what === "defer" ? { status: "deferred", revision_id: null } : { status: "pending", revision_id: null };
  await db.from("finding_changes").update(patch).eq("id", changeId).eq("manual_id", (rev as { manual_id: string }).manual_id).in("status", ["pending", "deferred", "included"]);
  revalidatePath(`/docs/editor/${revisionId}`);
}

/** AI · drafts the revision summary from the changed chapters (text of the base revision vs the draft). The author edits and saves. */
export async function aiSummary(input: { revisionId: string; reason?: string }): Promise<{ ok: true; summary: string; model: string; changed: number } | { ok: false; error: string }> {
  try {
    const { s, db, rev, manual, may } = await guard(input.revisionId);
    if (!may) return { ok: false, error: "Not allowed." };
    const { data: cur } = await db.from("revision_sections").select("ref,title,body_text,changed,deleted_at").eq("revision_id", rev.id).order("ord");
    const base = (rev as { based_on?: string | null }).based_on;
    const { data: old } = base ? await db.from("revision_sections").select("ref,body_text").eq("revision_id", base) : { data: [] };
    const before = new Map(((old ?? []) as { ref: string; body_text: string }[]).map((x) => [x.ref, x.body_text]));
    const changes = ((cur ?? []) as { ref: string; title: string | null; body_text: string; changed: boolean; deleted_at: string | null }[]).filter((x) => x.changed || x.deleted_at || (base && !before.has(x.ref)))
      .map((x) => ({ ref: x.ref, title: x.title ?? "", before: before.get(x.ref) ?? "", after: x.deleted_at ? "" : x.body_text }));
    if (!changes.length) return { ok: false, error: "No chapter is marked as changed yet." };
    const r = await draftSummary({ personId: s.person?.id ?? null, entity: manual.entity, manual: manual.title, rev: rev.rev, reason: input.reason, changes });
    return { ok: true, summary: r.summary, model: r.model, changed: changes.length };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
