"use server";
import { revalidatePath } from "next/cache";
import { getSession, basePost } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseServer } from "@/lib/supabase-server";
import { isCmm } from "@/lib/revisions";
import { callClaude } from "@/lib/ai";
import { ruleCodesIn } from "@/lib/regulation-items";
import { brief, decisionOf } from "@/lib/project-brief";
import type { Project, Task } from "@/lib/projects";
import { ANSWER_SYSTEM, SCOUT_SYSTEM, parseAnswer, parseScout, sourcesBlock, subjectOf, type Analysis, type Source } from "@/lib/project-ask";

/* PRJ-07 (17/12, Guillaume, 9HMAF) · « Ask S.A.M. » on a decision of the summary or on a question task. On request only.
 * 1. S.A.M. says where the answer would be (rule codes, words for the manuals) or that it is an internal choice.
 * 2. The texts are read in S.A.M.: Easy Access Rules loaded for the entity, published manuals the person may open.
 * 3. S.A.M. answers from those texts only, with its references; with no text it says so and answers nothing.
 * The analysis is a record (project_analyses, audit log). It changes nothing in the project: the person writes the answer. */
type Res = { ok: true; a: Analysis; saved: boolean } | { ok: false; error: string };
const FRONT = /^(cover|couverture|table des mati|contents|sommaire|liste des pages|list of effective|r[ée]visions?$|record of revisions|liste de diffusion|distribution list)/i;

export async function askSam(input: { id: string; question: string; taskId?: string | null }): Promise<Res> {
  const s = await getSession(); if (!s?.person) return { ok: false, error: "Your session has expired, sign in again." };
  const db = supabaseAdmin();
  const { data: pd } = await db.from("projects").select("*").eq("id", String(input.id)).maybeSingle(); if (!pd) return { ok: false, error: "Project not found." };
  const p = pd as Project;
  if (!s.group && !s.entities.includes(p.entity)) return { ok: false, error: "This project is outside your scope." };
  if (p.status !== "open" && p.status !== "on_hold") return { ok: false, error: "The project is closed." };
  const posts = s.roles.map(basePost);
  const lead = isCmm(s) || (p.owner_person ? s.person.id === p.owner_person : !!p.owner_role && posts.includes(basePost(p.owner_role)));
  // the question is read from the project, never taken from the browser
  let question = "", detail = "", taskId: string | null = null;
  if (input.taskId) {
    const { data: td } = await db.from("project_tasks").select("*").eq("id", String(input.taskId)).eq("project_id", p.id).maybeSingle(); if (!td) return { ok: false, error: "This task is no longer in the project: reload the page." };
    const t = td as Task;
    if (!lead && !(t.owner_person ? s.person.id === t.owner_person : !!t.owner_role && posts.includes(basePost(t.owner_role)))) return { ok: false, error: "Only the owner of the project, Compliance or the post of this task can ask." };
    question = t.title; detail = [t.detail, t.source].filter(Boolean).join(" · "); taskId = t.id;
  } else {
    if (!lead) return { ok: false, error: "Only the owner of the project or Compliance can ask on a decision." };
    const want = subjectOf(String(input.question ?? ""));
    const line = brief(p.description ?? "").decisions.map((x) => decisionOf(x).q).find((q) => subjectOf(q) === want);
    if (!line) return { ok: false, error: "This decision is no longer in the summary: reload the page." };
    question = line;
  }
  try {
    const { data: regs } = await db.from("regulations").select("id,key,title,short,items_version").contains("entities", [p.entity]).not("items_version", "is", null).eq("active", true);
    const R = (regs ?? []) as { id: string; key: string; title: string; short: string; items_version: string }[];
    const pivot = Object.entries(p.pivot ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("; ");
    const context = `Organisation: ${p.entity}. Project: ${p.title}.${pivot ? ` ${pivot}.` : ""}${brief(p.description ?? "").summary[0] ? `\nSummary of the project: ${brief(p.description ?? "").summary[0].slice(0, 900)}` : ""}`;
    const ask = `QUESTION: ${question}${detail ? `\nDetail of the task: ${detail.slice(0, 600)}` : ""}`;
    // 1 · where to look
    const scoutCall = await callClaude({ agent: "ask", personId: s.person.id, entity: p.entity, system: SCOUT_SYSTEM, maxTokens: 400, user: `${context}\nRule texts loaded in S.A.M. for this organisation: ${R.map((r) => r.short || r.title).join("; ") || "none"}.\n\n${ask}` });
    const scout = parseScout(scoutCall.text);
    const codes = [...new Set([...ruleCodesIn(`${question} ${detail}`), ...scout.codes])].slice(0, 10);
    // 2 · the texts, as held in S.A.M.
    const sources: Source[] = [];
    if (codes.length) for (const r of R) {
      const { data } = await db.from("regulation_items").select("ref,kind,code,title,body_text,ord").eq("regulation_id", r.id).eq("version", r.items_version).in("code", codes).or("change.is.null,change.neq.removed").order("ord").limit(80);
      const rows = ((data ?? []) as { ref: string; kind: string; code: string; title: string | null; body_text: string | null }[]).filter((x) => (x.body_text ?? "").trim());
      const rank = (k: string) => (k === "ir" ? 0 : k === "amc" ? 1 : 2);
      for (const it of rows.sort((a, b) => rank(a.kind) - rank(b.kind)).slice(0, 18)) sources.push({ id: `R${sources.length + 1}`, kind: "rule", ref: it.ref, title: it.title ?? "", text: (it.body_text ?? "").slice(0, it.kind === "ir" ? 5000 : 2200), href: `/reg/ear/${r.key}?code=${encodeURIComponent(it.code)}`, version: `${r.short || r.title} ${r.items_version}` });
    }
    const nRules = sources.length;
    const words: string[] = scout.words.map((w) => w.replace(/["']/g, "").trim()).filter(Boolean);
    if (words.length) {
      const sb = await supabaseServer(); // row-level security: only the manuals this person may open
      const { data } = await sb.from("revision_sections").select("ref,title,body_text,revision_id,revisions!inner(manual_id,step,rev,created_at,manuals!inner(code,title,entity))").is("deleted_at", null)
        .textSearch("body_text", words.map((w) => (w.includes(" ") ? `"${w}"` : w)).join(" or "), { type: "websearch", config: "simple" }).in("revisions.step", ["published", "repository"]).eq("revisions.manuals.entity", p.entity).limit(200);
      type Row = { ref: string; title: string | null; body_text: string; revision_id: string; revisions: { manual_id: string; rev: string; created_at: string; manuals: { code: string; title: string; entity: string } } };
      const hits = ((data ?? []) as unknown as Row[]).filter((h) => h.revisions?.manuals?.entity === p.entity && !FRONT.test((h.title ?? "").trim()) && !/^0(\.|$)/.test(h.ref));
      const latest = new Map<string, { rev: string; at: string }>(); // the text in force: the latest published revision of each manual
      for (const h of hits) { const c = latest.get(h.revisions.manual_id); if (!c || h.revisions.created_at > c.at) latest.set(h.revisions.manual_id, { rev: h.revision_id, at: h.revisions.created_at }); }
      const scored = hits.filter((h) => latest.get(h.revisions.manual_id)?.rev === h.revision_id).map((h) => {
        const low = h.body_text.toLowerCase(), head = `${h.ref} ${h.title ?? ""}`.toLowerCase(); let sc = 0, first = -1;
        for (const w of words) { const n = low.split(w).length - 1; if (n) { sc += 4 + Math.min(n, 6); const i = low.indexOf(w); if (first < 0 || i < first) first = i; } if (head.includes(w)) sc += 5; }
        return { h, sc, first: Math.max(0, first) };
      }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 6);
      for (const { h, first } of scored) { const from = Math.max(0, first - 700); sources.push({ id: `M${sources.length - nRules + 1}`, kind: "manual", ref: `${h.revisions.manuals.code} ${h.ref}`, title: h.title ?? "", text: h.body_text.slice(from, from + 3200), href: `/docs/manual/${h.revisions.manual_id}`, version: `Rev ${h.revisions.rev}` }); }
    }
    // 2b · 17/12 (Guillaume: « look at our previous applications, the MSM goes with the rest of the AOC OPS application ») · how the
    // organisation files: the forms of this project and what each is sent with, the kinds of application with their checklist,
    // the applications already filed as S.A.M. holds them (the portal readings included)
    const practice: Source[] = []; const P = () => `P${practice.length + 1}`;
    const keys = [...new Set([...words, ...(`${question} ${detail}`.match(/\b[A-Z][A-Z0-9-]{2,}\b/g) ?? []).map((w) => w.toLowerCase())])].filter((w) => w.length >= 3);
    const hit = (t: string) => { const low = t.toLowerCase(); return keys.reduce((n, w) => n + (low.includes(w) ? 1 : 0), 0); };
    const { data: tk } = await db.from("project_tasks").select("id,num,title,detail,status,link_kind,link_ref,for_app,authority").eq("project_id", p.id).neq("status", "not_needed").order("ord");
    const T = (tk ?? []) as Task[]; const byT = new Map(T.map((t) => [t.id, t])); const forms = T.filter((t) => t.link_kind === "authority_file");
    if (forms.length) {
      const { data: dp } = await db.from("project_task_deps").select("task_id,depends_on").in("task_id", T.map((t) => t.id));
      const D = (dp ?? []) as { task_id: string; depends_on: string }[];
      const lines = forms.map((a) => { const filing = T.find((t) => t.for_app === a.id);
        const waits = [...new Set(D.filter((d) => d.task_id === a.id || (filing && d.task_id === filing.id)).map((d) => d.depends_on))].map((id) => byT.get(id)).filter((t): t is Task => !!t && t.id !== filing?.id && t.id !== a.id);
        return `- ${a.title}${a.authority ? ` (${a.authority})` : ""}: sent once these are ready, and with them: ${waits.map((t) => t.title).join("; ") || "nothing listed"}`; });
      practice.push({ id: P(), kind: "practice", ref: "This project", title: "its applications and what each is sent with", text: lines.join("\n").slice(0, 7000), href: `/proj/boards/${p.id}#forms`, version: null });
    }
    const { data: ty } = await db.from("authority_file_types").select("code,name,family,entities,checklist,active").contains("entities", [p.entity]);
    for (const t of ((ty ?? []) as { code: string; name: string; family: string; checklist: { label: string; entities?: string[] }[] | null; active?: boolean | null }[]).filter((t) => t.active !== false)
      .map((t) => ({ t, text: `Kind of application "${t.name}" (${t.code}, ${t.family}). Its dossier holds:\n${(t.checklist ?? []).filter((c) => !c.entities?.length || c.entities.includes(p.entity)).map((c) => `- ${c.label}`).join("\n") || "- no checklist"}` })).map((x) => ({ ...x, sc: hit(x.text) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 4))
      practice.push({ id: P(), kind: "practice", ref: `Application type ${t.t.code}`, title: t.t.name, text: t.text.slice(0, 2500), href: "/proj/auth", version: null });
    const { data: af } = await db.from("authority_files").select("id,title,type_code,category,authority,stage,portal_ref,submitted_at,decision_at,outcome,last_exchange,lessons,trigger_note").eq("entity", p.entity).order("created_at", { ascending: false }).limit(300);
    for (const x of ((af ?? []) as { id: string; title: string; type_code: string; category: string | null; authority: string | null; stage: string; portal_ref: string | null; submitted_at: string | null; decision_at: string | null; outcome: string | null; last_exchange: string | null; lessons: string | null; trigger_note: string | null }[])
      .map((a) => ({ a, text: `Application filed: "${a.title}" (${a.type_code}${a.category ? `, ${a.category}` : ""}${a.authority ? `, ${a.authority}` : ""}${a.portal_ref ? `, ${a.portal_ref}` : ""}). Stage: ${a.stage}${a.submitted_at ? `, submitted ${a.submitted_at.slice(0, 10)}` : ""}${a.decision_at ? `, decision ${a.decision_at.slice(0, 10)}${a.outcome ? ` (${a.outcome})` : ""}` : ""}.${a.trigger_note ? ` Trigger: ${a.trigger_note}.` : ""}${a.last_exchange ? ` Last exchange: ${a.last_exchange}` : ""}${a.lessons ? ` Lessons: ${a.lessons}` : ""}` })).map((x) => ({ ...x, sc: hit(x.text) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, 8))
      practice.push({ id: P(), kind: "practice", ref: x.a.portal_ref ?? x.a.type_code, title: x.a.title, text: x.text.slice(0, 1400), href: `/proj/auth/${x.a.id}`, version: null });
    sources.splice(nRules, 0, ...practice); // the rules, then our practice, then the manuals
    // 3 · the analysis, from those texts only
    let out: Omit<ReturnType<typeof parseAnswer>, "read">; let model = scoutCall.model; let used = sources;
    if (!sources.length) {
      out = scout.nature === "internal"
        ? { verdict: "internal", answer: "", reasoning: scout.why || "No rule and no procedure of the manuals settles this: it is a choice of the organisation.", missing: "", cites: [] }
        : { verdict: "no_text", answer: "", reasoning: scout.why || "A text should settle this.", missing: `S.A.M. holds no text on it${codes.length ? ` (looked for ${codes.join(", ")})` : ""}: neither in the rules loaded for ${p.entity} nor in its published manuals.`, cites: [] };
    } else {
      const block = sourcesBlock(sources); used = block.used;
      const call = await callClaude({ agent: "ask", personId: s.person.id, entity: p.entity, system: ANSWER_SYSTEM, maxTokens: 1800, user: `${context}\n\n${ask}\n\nSOURCES (the only texts you may use):\n${block.text}` });
      const parsed = parseAnswer(call.text, used); model = call.model;
      if (!parsed.read) { // never a made-up verdict: an answer that cannot be read is an error, kept for the record
        await db.from("audit_log").insert({ actor: s.person.id, entity: p.entity, object_type: "project", object_id: p.id, action: "project_question_analysis_unread", after: { question, stop: call.stop ?? null, raw: call.text.slice(0, 1500) } });
        return { ok: false, error: "S.A.M. read the texts but its analysis came back unreadable. Ask again." };
      }
      const { read: _read, ...rest } = parsed; void _read; out = rest;
    }
    const a: Analysis = { project_id: p.id, task_id: taskId, subject: subjectOf(question), question, ...out, searched: { rules: used.filter((x) => x.kind === "rule").length, manuals: used.filter((x) => x.kind === "manual").length, practice: used.filter((x) => x.kind === "practice").length, codes, words }, model, asked_by: s.person.id, created_at: new Date().toISOString() };
    const { data: row, error } = await db.from("project_analyses").insert(a).select("id").maybeSingle();
    if (row) a.id = (row as { id: string }).id;
    await db.from("audit_log").insert({ actor: s.person.id, entity: p.entity, object_type: "project", object_id: p.id, action: "project_question_analysed", after: { question, task: taskId, verdict: a.verdict, answer: a.answer, cites: a.cites.map((c) => c.ref), searched: a.searched, model } });
    if (!error) revalidatePath(`/proj/boards/${p.id}`);
    return { ok: true, a, saved: !error };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "S.A.M. could not analyse the question. Ask again." }; }
}
