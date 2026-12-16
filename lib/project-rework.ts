/* PRJ-04 (10/12/2026, Guillaume) · rework a project that already exists, with the answers the owner gave on its page.
 * The project as it stands is given back to S.A.M. as "its previous proposal", with the decisions answered and the assumptions
 * judged; S.A.M. returns the adjusted plan, and the difference is shown: tasks to add, to change, no longer needed. Nothing is
 * written here: S.A.M. proposes, the owner ticks what is applied.
 * What has been started, finished, linked to a real object or given a document is a fact: it is sent as such and never proposed
 * for a change. A task "no longer needed" is not deleted: it becomes Not needed, with its reason. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dep, Phase, Project, Task } from "@/lib/projects";
import { contextFor, sanitizePlan, type Plan, type PlanTask } from "@/lib/project-plan";
import { callClaudeResearch } from "@/lib/ai";
import { mergeChanges, mergeChangeSets, parseLenientInfo, reasonsOf, type Reason } from "@/lib/plan-merge";
import { assumptionOf, brief, decisionOf, mergeBrief, riskOf, type Judged, type Settled } from "@/lib/project-brief";

export type Current = { phases: Phase[]; tasks: Task[]; deps: Dep[]; plan: Plan; keyOf: Map<string, string>; idOf: Map<string, string>; locked: Set<string>; dropped: Task[]; wording: Set<string>; closedRisks: string[] };
export type ClosedRisk = { risk: string; because: string };
export type Change = { key: string; title: string; what: { field: string; before: string; after: string }[]; because?: string; asked?: boolean };
/* 14/12 · each line says why S.A.M. proposes it and whether it follows from what the owner asked (asked) or is a suggestion of
 * S.A.M. (not asked: shown apart and not ticked). closedRisks: the risks the rework closes, with the reason. */
export type Rework = { settled: Settled[]; judged: Judged[]; closedRisks: ClosedRisk[]; plan: Plan; add: (PlanTask & Partial<Reason>)[]; change: Change[]; drop: { key: string; title: string; because?: string; asked?: boolean }[]; locked: number; summaryBefore: string; model: string; rounds?: number };

// keys as S.A.M. gives them back (sanitizePlan): lower case, letters, digits and "_", 40 characters, unique in the project
const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
function keysOf(all: Task[]): Map<string, string> { const out = new Map<string, string>(); const used = new Set<string>(); for (const t of all) { let k = slug(t.key ?? "") || `id_${t.id.slice(0, 8)}`; while (used.has(k)) k += "_"; used.add(k); out.set(t.id, k); } return out; }
/** The project as a plan: its phases and tasks under their keys, what is left open of its decisions and assumptions. */
export async function currentPlan(db: SupabaseClient, p: Project): Promise<Current> {
  const [{ data: ph }, { data: tk }, { data: fl }] = await Promise.all([
    db.from("project_phases").select("*").eq("project_id", p.id).order("ord"),
    db.from("project_tasks").select("*").eq("project_id", p.id).order("ord"),
    db.from("project_task_files").select("task_id").eq("project_id", p.id),
  ]);
  const phases = (ph ?? []) as Phase[]; const all = (tk ?? []) as Task[];
  const { data: dp } = all.length ? await db.from("project_task_deps").select("task_id,depends_on").in("task_id", all.map((t) => t.id)) : { data: [] };
  const deps = (dp ?? []) as Dep[]; const withFile = new Set(((fl ?? []) as { task_id: string }[]).map((f) => f.task_id));
  const tasks = all.filter((t) => t.status !== "not_needed"); const dropped = all.filter((t) => t.status === "not_needed");
  const keyOf = keysOf(all); const idOf = new Map([...keyOf].map(([id, k]) => [k, id])); const keyFor = (t: Task) => keyOf.get(t.id)!;
  const locked = new Set(tasks.filter((t) => t.status !== "todo" || !!t.link_id || withFile.has(t.id)).map(keyFor));
  const phaseKey = new Map<string, string>(); { const used = new Set<string>(); for (const x of phases) { let k = slug(x.key ?? "") || slug(x.label) || `ph_${x.id.slice(0, 6)}`; while (used.has(k)) k += "_"; used.add(k); phaseKey.set(x.id, k); } }
  const b = brief(p.description ?? "");
  const wording = new Set(tasks.filter((t) => !!t.owner_edited).map(keyFor));
  const plan: Plan = {
    summary: b.summary.join(" "), risks: b.risks.filter((x) => !riskOf(x).closed),
    assumptions: b.assumptions.map(assumptionOf).filter((x) => !x.v || /^not reviewed/i.test(x.v)).map((x) => x.a),
    questions: b.decisions.map(decisionOf).filter((x) => x.open).map((x) => x.q),
    phases: phases.map((x) => ({ key: phaseKey.get(x.id)!, label: x.label })),
    tasks: tasks.map((t) => ({ key: keyFor(t), phase: (t.phase_id && phaseKey.get(t.phase_id)) || phaseKey.get(phases[0]?.id ?? "") || "tasks", title: t.title, detail: t.detail ?? undefined, owner_role: t.owner_role, days: t.days,
      deps: deps.filter((d) => d.task_id === t.id).map((d) => keyOf.get(d.depends_on)).filter((x): x is string => !!x), kind: t.kind ?? undefined, link_kind: t.link_kind ?? undefined, link_ref: t.link_ref ?? undefined, basis: t.source ?? undefined, source: t.source ?? undefined })),
  };
  return { phases, tasks, deps, plan, keyOf, idOf, locked, dropped, wording, closedRisks: b.risks.filter((x) => riskOf(x).closed) };
}

/** What the owner settled on the page, as the instruction given to S.A.M. Empty when nothing was answered or judged. */
export function ownerFeedback(p: Project, cur: Current): { text: string; answered: number; judged: number } {
  const b = brief(p.description ?? "");
  const D = b.decisions.map(decisionOf), A = b.assumptions.map(assumptionOf);
  const given = D.filter((x) => !x.open && x.a), ok = A.filter((x) => /^confirm/i.test(x.v)), no = A.filter((x) => /^(reject|chang)/i.test(x.v));
  const asked = [...cur.tasks, ...cur.dropped].filter((t) => (t.answer ?? "").trim());
  const text = [
    "THE PROJECT IS UNDER WAY. This is not a new plan: it is the project as it stands today, to adjust to what its owner has now settled.",
    `Tasks already started, finished, or tied to a real file (keys: ${[...cur.locked].join(", ") || "none"}) are facts: never change their title, owner or days (only their "deps" when the owner asks for it).`,
    cur.dropped.length ? `Tasks the owner already declared not needed (do NOT add them again, under any wording): ${cur.dropped.map((t) => t.title).join(" | ")}` : "",
    "Keep the key of every task you keep. Change a task only when an answer below requires it. Add a task only when an answer requires it. Leave a task out only when an answer makes it useless. Do not reword, reorder or re-estimate the rest.",
    given.length ? `Answers of the owner (settled: remove these questions and adapt the tasks): ${given.map((x) => `${x.q} → ${x.a}`).join(" | ")}` : "",
    asked.length ? `Answers received to the "Ask" tasks (facts now: adapt the tasks, and settle the decisions and assumptions they answer): ${asked.map((t) => `"${t.title}" → ${t.answer}`).join(" | ")}` : "",
    ok.length ? `Assumptions confirmed by the owner (now facts, do not list them as assumptions any more): ${ok.map((x) => x.a).join(" | ")}` : "",
    no.length ? `Assumptions the owner rejects or corrects (rebuild the tasks that relied on them): ${no.map((x) => `"${x.a}" is ${/^reject/i.test(x.v) ? "NOT true" : "to change"}${x.v.includes(":") ? `; what is true: ${x.v.slice(x.v.indexOf(":") + 1).trim()}` : ""}`).join(" | ")}` : "",
    "Decisions still open and assumptions not reviewed yet stay as they are, in questions and assumptions.",
    "summary: say where the project stands now and where its critical path runs, given the answers.",
  ].filter(Boolean).join("\n");
  return { text, answered: given.length + asked.length, judged: ok.length + no.length };
}

const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
/** The difference between the project and the adjusted plan, on what may still be changed. */
/* 16/12 (Guillaume, 9HMAF) · `only`: the keys S.A.M. itself named in its changes. A task it did not name is never shown as changed
 * or no longer needed, whatever the tidying of the plan did to it: one answer (« the MSM needs a change ») must give the few lines
 * it calls for, not a list of side effects. The « after » of a task is shown as what is added and what is removed, not as two
 * whole lists to compare by eye. */
export function diff(cur: Current, next: Plan, why: Map<string, Reason> = new Map(), only?: Set<string>): Pick<Rework, "add" | "change" | "drop" | "locked"> {
  const named = (k: string) => !only || only.has(k);
  const afterOf = (a: string[], b: string[]): Change["what"] => { const plus = b.filter((x) => !a.includes(x)), minus = a.filter((x) => !b.includes(x));
    return [...(plus.length ? [{ field: "Now also waits for", before: "", after: plus.map(titleOf).join("; ") }] : []), ...(minus.length ? [{ field: "No longer waits for", before: minus.map(titleOf).join("; "), after: "" }] : [])]; };
  const byKey = new Map(cur.plan.tasks.map((t) => [t.key, t])); const nextKeys = new Set(next.tasks.map((t) => t.key));
  const titleOf = (k: string) => next.tasks.find((t) => t.key === k)?.title ?? byKey.get(k)?.title ?? k;
  const phaseLabel = (pl: Plan, k: string) => pl.phases.find((x) => x.key === k)?.label ?? k;
  const add: Rework["add"] = []; const change: Change[] = []; const w = (k: string) => why.get(k) ?? {};
  for (const t of next.tasks) {
    const c = byKey.get(t.key); if (!c) { add.push({ ...t, ...w(t.key) }); continue; }
    if (!named(t.key)) continue;
    const what: Change["what"] = []; const a = [...new Set(c.deps ?? [])].sort(), b = [...new Set(t.deps ?? [])].sort();
    if (cur.locked.has(t.key)) { // started or done: only its "after" may change (14/12)
      if (a.join("|") !== b.join("|")) change.push({ key: t.key, title: c.title, what: afterOf(a, b), ...w(t.key) });
      continue;
    }
    if (norm(c.title) !== norm(t.title)) what.push({ field: "Title", before: c.title, after: t.title });
    if (norm(c.owner_role) !== norm(t.owner_role)) what.push({ field: "Post", before: c.owner_role ?? "none", after: t.owner_role ?? "none" });
    if ((c.days ?? null) !== (t.days ?? null)) what.push({ field: "Days", before: c.days ? String(c.days) : "none", after: t.days ? String(t.days) : "none" });
    if (norm(c.detail) !== norm(t.detail) && norm(t.detail)) what.push({ field: "Detail", before: c.detail ?? "none", after: t.detail ?? "" });
    if (norm(phaseLabel(cur.plan, c.phase)) !== norm(phaseLabel(next, t.phase))) what.push({ field: "Phase", before: phaseLabel(cur.plan, c.phase), after: phaseLabel(next, t.phase) });
    if (a.join("|") !== b.join("|")) what.push(...afterOf(a, b));
    if (what.length) change.push({ key: t.key, title: c.title, what, ...w(t.key) });
  }
  const drop = cur.plan.tasks.filter((t) => !nextKeys.has(t.key) && !cur.locked.has(t.key) && named(t.key)).map((t) => ({ key: t.key, title: t.title, ...w(t.key) }));
  return { add, change, drop, locked: cur.locked.size };
}

/** The summary of the project after a rework (see mergeBrief): settled = decisions answered by an "Ask" answer; judged = assumptions. */
export function briefAfter(p: Project, next: Plan, settled: Settled[] = [], judged: Judged[] = [], closedRisks: ClosedRisk[] = []): string {
  return mergeBrief(p.description ?? "", next, settled, judged, closedRisks);
}

/* 11/12 (Guillaume) · "The plan was cut before the end" on a project of 40+ tasks: S.A.M. no longer writes the whole plan again,
 * only its changes (add / change / drop), merged here into the project as it stands. The answer stays short whatever the size. */
const REWORK = `You adjust the plan of a project that is UNDER WAY in an aviation organisation of Clair Group (EASA rules; TM-CAD for Astonjet Ltd, DSAC/OSAC in France; a project may also file with a foreign authority such as the San Marino CAA, SMAR).
You receive the project as it stands (tasks with their keys) and what its owner has settled. Return ONLY the changes, as one JSON object, nothing before or after:
{"summary":"2 or 3 sentences, 60 words at most: where the project stands and where its critical path runs","questions":["decisions still open, max 6"],"assumptions":["assumptions still to review, max 6"],"risks":["max 4"],"phases":[{"key":"new_phase_key","label":"only for a NEW phase"}],
 "add":[{"key":"short_key","phase":"phase key","title":"…","detail":"…","owner_role":"POST","days":5,"deps":["key"],"link_kind":"authority_file","link_ref":"","kind":"application","basis":"…"}],
 "change":[{"key":"existing key","title":"only the fields that change","owner_role":"…","days":3,"deps":["key"],"phase":"…","detail":"…"}],
 "drop":["keys of tasks no longer needed"],
 "settled":[{"question":"an open decision, word for word","answer":"what settles it","from":"title of the Ask task that gave the answer"}],
 "closed_risks":[{"risk":"an open risk, word for word","because":"what shows it no longer applies (task done on dd/mm, note, answer)"}],
 "judged":[{"assumption":"an assumption not reviewed, word for word","verdict":"confirmed|rejected|changed","text":"what is true","from":"title of the Ask task"}]}
Every item of "add", "change" and "drop" also carries "because" (one short sentence: which answer, or which words of the owner's instruction, require it) and "asked" (true when it follows from the owner's instruction or answers; false when it is only a suggestion of yours). In "drop", give objects: {"key":"…","because":"…","asked":true}.
Rules:
- The owner's instruction is an order: do ALL of what it asks (a dependency to add, a link to remove, a title to change…). When it says "change nothing else" (or the like), return NOTHING beyond it: no suggestion at all.
- Change, add or drop only what an answer of the owner requires. Do not reword, re-estimate or reorder anything else. A task left out of "change" and "drop" stays as it is.
- Never change nor drop a task marked "locked": it is started, finished or tied to a real file. Only its "deps" may change, and only when the owner asks for it.
- Never add again a task the owner declared not needed.
- One application = ONE official form of ONE authority, under its official name ("SM 64A: Nominated Airworthiness Coordinator"). Never group several forms, never name an application after a document attached to it.
- Same task rules as the plan: title starts with a verb (except applications), one post, realistic days, real deps on existing or added keys.
- No task about fees, payments, invoices or costs: they are not the business of the project (11/12, owner).
- A task marked "wording_kept" was corrected by hand by the owner: never change its title, detail or linked object, and never propose the wording the owner replaced.
- "summary" describes the project as its TASKS stand today: a task with status "done" is done (see its done date, note and answer), so never say that what it delivered is still pending or awaited; rely on the statuses, notes, answers and decisions given, never on the previous summary.
- "risks" is the full list of risks still OPEN after the change. When a done task, a note, an answer or a decision shows that an open risk no longer applies, put it in "closed_risks" (word for word, with why) and leave it out of "risks". Never list again a risk given as closed.
- "questions" and "assumptions" are the full lists AFTER the change: remove what the owner answered or judged, keep what is still open.
- When an answer to an "Ask" task settles an open decision or confirms / rejects an assumption, put it in "settled" or "judged" (word for word, with its source) and remove it from "questions" / "assumptions". Never invent an answer.`;

const cut = (x: unknown, n: number) => { const t = String(x ?? "").replace(/\s+/g, " ").trim(); return t ? (t.length > n ? t.slice(0, n) + "…" : t) : undefined; };
/** The project as S.A.M. reads it for a rework: tasks with their state (status, done date, note, answer), what the owner corrected by
 *  hand, decisions as answered, risks open and closed (14/12: the summary went back to "access still pending" on a task done). */
export function compactOf(cur: Current, p: Pick<Project, "description">) {
  const byKey = new Map(cur.tasks.map((t) => [cur.keyOf.get(t.id)!, t]));
  const decided = brief(p.description ?? "").decisions.map(decisionOf).filter((x) => !x.open && x.a).map((x) => `${x.q} -> ${x.a}`);
  return { summary: cur.plan.summary, questions: cur.plan.questions, assumptions: cur.plan.assumptions, risks: cur.plan.risks, closed_risks: cur.closedRisks.map((x) => riskOf(x).r), decided, phases: cur.plan.phases,
    tasks: cur.plan.tasks.map((t) => { const x = byKey.get(t.key);
      return { key: t.key, phase: t.phase, title: t.title, owner_role: t.owner_role, days: t.days, deps: t.deps, link_kind: t.link_kind, link_ref: t.link_ref,
        status: x?.status ?? "todo", ...(x?.done_at ? { done_on: x.done_at } : {}), ...(cut(x?.note, 240) ? { note: cut(x?.note, 240) } : {}), ...(cut(x?.answer, 240) ? { answer: cut(x?.answer, 240) } : {}),
        ...(cur.wording.has(t.key) ? { wording_kept: true, detail: cut(t.detail, 300) } : {}), ...(cur.locked.has(t.key) ? { locked: true } : {}) }; }) };
}
/** What was already received, for a continuation call after an answer cut before its end (14/12). */
export function receivedOf(raw: unknown): string {
  const c = (raw ?? {}) as Record<string, unknown>; const keys = (k: string) => (Array.isArray(c[k]) ? (c[k] as unknown[]).map((x) => (typeof x === "string" ? x : String((x as { key?: string })?.key ?? ""))).filter(Boolean) : []);
  return `add: ${keys("add").join(", ") || "none"}; change: ${keys("change").join(", ") || "none"}; drop: ${keys("drop").join(", ") || "none"}`;
}
export const MAX_ROUNDS = 4;

export async function reworkPlan(db: SupabaseClient, who: { personId: string | null }, p: Project, cur: Current, instruction: string): Promise<{ plan: Plan; model: string; settled: Settled[]; judged: Judged[]; closedRisks: ClosedRisk[]; why: Map<string, Reason>; rounds: number }> {
  const ctx = await contextFor(db, p.entity);
  const compact = compactOf(cur, p);
  const user = [`PROJECT: ${p.title} (target ${p.target_date ?? "none"}, today ${new Date().toISOString().slice(0, 10)})`, `THE PROJECT AS IT STANDS (JSON):\n${JSON.stringify(compact)}`, `WHAT THE OWNER HAS SETTLED AND ASKS:\n${instruction}`, `WHAT S.A.M. HOLDS:\n${ctx.text.slice(0, 9000)}`].join("\n\n");
  // 14/12 · an answer cut before its end is completed by further calls ("the rest"), merged, instead of failing or keeping half
  let raw: unknown = null; let model = ""; let rounds = 0;
  for (; rounds < MAX_ROUNDS; ) {
    rounds++;
    const more = rounds === 1 ? user : `${user}\n\nYOUR PREVIOUS ANSWER WAS CUT BEFORE ITS END. Already received, do NOT repeat: ${receivedOf(raw)}.\nReturn ONLY the remaining changes, in the same JSON format; keep each detail and "because" short. Omit "summary", "questions", "assumptions" and "risks" if you gave them already.`;
    const r = await callClaudeResearch({ agent: "plan", personId: who.personId, entity: p.entity, system: REWORK, user: more, maxTokens: 16000, web: false, maxSearches: 0 });
    model = r.model; const { value, cut: wasCut } = parseLenientInfo(r.text);
    if (!value && rounds === 1) throw new Error("S.A.M. did not return the changes. Ask again.");
    raw = rounds === 1 ? value : mergeChangeSets(raw, value);
    if (!wasCut) break;
  }
  const plan = sanitizePlan(mergeChanges(cur.plan, raw, cur.locked, cur.wording), ctx, Infinity); // the whole project, however long
  if (!plan.tasks.length) throw new Error("S.A.M. returned an empty plan. Ask again.");
  const R = raw as { settled?: unknown; judged?: unknown; closed_risks?: unknown };
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const openQ = cur.plan.questions, openA = cur.plan.assumptions, near = (a: string, list: string[]) => list.find((x) => x.trim().toLowerCase() === String(a ?? "").trim().toLowerCase());
  // only what was really open, word for word, and with an answer
  const settled: Settled[] = arr(R.settled).map((x) => ({ question: near(String(x.question), openQ) ?? "", answer: String(x.answer ?? "").trim(), from: String(x.from ?? "").trim() || undefined })).filter((x) => x.question && x.answer).slice(0, 12);
  const judged: Judged[] = arr(R.judged).map((x) => ({ assumption: near(String(x.assumption), openA) ?? "", verdict: (["confirmed", "rejected", "changed"].includes(String(x.verdict)) ? x.verdict : "") as Judged["verdict"], text: String(x.text ?? "").trim() || undefined, from: String(x.from ?? "").trim() || undefined })).filter((x) => x.assumption && x.verdict).slice(0, 12);
  const closedRisks: ClosedRisk[] = arr(R.closed_risks).map((x) => ({ risk: near(String(x.risk), cur.plan.risks) ?? "", because: String(x.because ?? "").trim().slice(0, 300) })).filter((x) => x.risk).slice(0, 8);
  // a risk closed stays out of the open list even when S.A.M. lists it again
  plan.risks = plan.risks.filter((r) => !closedRisks.some((c) => c.risk.trim().toLowerCase() === r.trim().toLowerCase()));
  return { plan, model, settled, judged, closedRisks, why: reasonsOf(raw), rounds };
}
