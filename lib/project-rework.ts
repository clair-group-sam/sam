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
import { mergeChanges, parseLenient } from "@/lib/plan-merge";
import { assumptionOf, brief, decisionOf, mergeBrief, type Judged, type Settled } from "@/lib/project-brief";

export type Current = { phases: Phase[]; tasks: Task[]; deps: Dep[]; plan: Plan; keyOf: Map<string, string>; idOf: Map<string, string>; locked: Set<string>; dropped: Task[] };
export type Change = { key: string; title: string; what: { field: string; before: string; after: string }[] };
export type Rework = { settled: Settled[]; judged: Judged[]; plan: Plan; add: PlanTask[]; change: Change[]; drop: { key: string; title: string }[]; locked: number; summaryBefore: string; model: string };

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
  const plan: Plan = {
    summary: b.summary.join(" "), risks: b.risks,
    assumptions: b.assumptions.map(assumptionOf).filter((x) => !x.v || /^not reviewed/i.test(x.v)).map((x) => x.a),
    questions: b.decisions.map(decisionOf).filter((x) => x.open).map((x) => x.q),
    phases: phases.map((x) => ({ key: phaseKey.get(x.id)!, label: x.label })),
    tasks: tasks.map((t) => ({ key: keyFor(t), phase: (t.phase_id && phaseKey.get(t.phase_id)) || phaseKey.get(phases[0]?.id ?? "") || "tasks", title: t.title, detail: t.detail ?? undefined, owner_role: t.owner_role, days: t.days,
      deps: deps.filter((d) => d.task_id === t.id).map((d) => keyOf.get(d.depends_on)).filter((x): x is string => !!x), kind: t.kind ?? undefined, link_kind: t.link_kind ?? undefined, link_ref: t.link_ref ?? undefined, basis: t.source ?? undefined, source: t.source ?? undefined })),
  };
  return { phases, tasks, deps, plan, keyOf, idOf, locked, dropped };
}

/** What the owner settled on the page, as the instruction given to S.A.M. Empty when nothing was answered or judged. */
export function ownerFeedback(p: Project, cur: Current): { text: string; answered: number; judged: number } {
  const b = brief(p.description ?? "");
  const D = b.decisions.map(decisionOf), A = b.assumptions.map(assumptionOf);
  const given = D.filter((x) => !x.open && x.a), ok = A.filter((x) => /^confirm/i.test(x.v)), no = A.filter((x) => /^(reject|chang)/i.test(x.v));
  const asked = [...cur.tasks, ...cur.dropped].filter((t) => (t.answer ?? "").trim());
  const text = [
    "THE PROJECT IS UNDER WAY. This is not a new plan: it is the project as it stands today, to adjust to what its owner has now settled.",
    `Tasks already started, finished, or tied to a real file (keys: ${[...cur.locked].join(", ") || "none"}) are facts: return each of them unchanged, same key, same title, same owner, same days.`,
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
export function diff(cur: Current, next: Plan): Pick<Rework, "add" | "change" | "drop" | "locked"> {
  const byKey = new Map(cur.plan.tasks.map((t) => [t.key, t])); const nextKeys = new Set(next.tasks.map((t) => t.key));
  const titleOf = (k: string) => next.tasks.find((t) => t.key === k)?.title ?? byKey.get(k)?.title ?? k;
  const phaseLabel = (pl: Plan, k: string) => pl.phases.find((x) => x.key === k)?.label ?? k;
  const add: PlanTask[] = []; const change: Change[] = [];
  for (const t of next.tasks) {
    const c = byKey.get(t.key); if (!c) { add.push(t); continue; }
    if (cur.locked.has(t.key)) continue;
    const what: Change["what"] = [];
    if (norm(c.title) !== norm(t.title)) what.push({ field: "Title", before: c.title, after: t.title });
    if (norm(c.owner_role) !== norm(t.owner_role)) what.push({ field: "Post", before: c.owner_role ?? "none", after: t.owner_role ?? "none" });
    if ((c.days ?? null) !== (t.days ?? null)) what.push({ field: "Days", before: c.days ? String(c.days) : "none", after: t.days ? String(t.days) : "none" });
    if (norm(c.detail) !== norm(t.detail) && norm(t.detail)) what.push({ field: "Detail", before: c.detail ?? "none", after: t.detail ?? "" });
    if (norm(phaseLabel(cur.plan, c.phase)) !== norm(phaseLabel(next, t.phase))) what.push({ field: "Phase", before: phaseLabel(cur.plan, c.phase), after: phaseLabel(next, t.phase) });
    const a = [...new Set(c.deps ?? [])].sort(), b = [...new Set(t.deps ?? [])].sort();
    if (a.join("|") !== b.join("|")) what.push({ field: "After", before: a.map(titleOf).join("; ") || "nothing", after: b.map(titleOf).join("; ") || "nothing" });
    if (what.length) change.push({ key: t.key, title: c.title, what });
  }
  const drop = cur.plan.tasks.filter((t) => !nextKeys.has(t.key) && !cur.locked.has(t.key)).map((t) => ({ key: t.key, title: t.title }));
  return { add, change, drop, locked: cur.locked.size };
}

/** The summary of the project after a rework (see mergeBrief): settled = decisions answered by an "Ask" answer; judged = assumptions. */
export function briefAfter(p: Project, next: Plan, settled: Settled[] = [], judged: Judged[] = []): string {
  return mergeBrief(p.description ?? "", next, settled, judged);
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
 "judged":[{"assumption":"an assumption not reviewed, word for word","verdict":"confirmed|rejected|changed","text":"what is true","from":"title of the Ask task"}]}
Rules:
- Change, add or drop only what an answer of the owner requires. Do not reword, re-estimate or reorder anything else. A task left out of "change" and "drop" stays as it is.
- Never change nor drop a task marked "locked": it is started, finished or tied to a real file.
- Never add again a task the owner declared not needed.
- One application = ONE official form of ONE authority, under its official name ("SM 64A: Nominated Airworthiness Coordinator"). Never group several forms, never name an application after a document attached to it.
- Same task rules as the plan: title starts with a verb (except applications), one post, realistic days, real deps on existing or added keys.
- No task about fees, payments, invoices or costs: they are not the business of the project (11/12, owner).
- "questions" and "assumptions" are the full lists AFTER the change: remove what the owner answered or judged, keep what is still open.
- When an answer to an "Ask" task settles an open decision or confirms / rejects an assumption, put it in "settled" or "judged" (word for word, with its source) and remove it from "questions" / "assumptions". Never invent an answer.`;

export async function reworkPlan(db: SupabaseClient, who: { personId: string | null }, p: Project, cur: Current, instruction: string): Promise<{ plan: Plan; model: string; settled: Settled[]; judged: Judged[] }> {
  const ctx = await contextFor(db, p.entity);
  const compact = { summary: cur.plan.summary, questions: cur.plan.questions, assumptions: cur.plan.assumptions, risks: cur.plan.risks, phases: cur.plan.phases,
    tasks: cur.plan.tasks.map((t) => ({ key: t.key, phase: t.phase, title: t.title, owner_role: t.owner_role, days: t.days, deps: t.deps, link_kind: t.link_kind, ...(cur.locked.has(t.key) ? { locked: true } : {}) })) };
  const user = [`PROJECT: ${p.title} (target ${p.target_date ?? "none"}, today ${new Date().toISOString().slice(0, 10)})`, `THE PROJECT AS IT STANDS (JSON):\n${JSON.stringify(compact)}`, `WHAT THE OWNER HAS SETTLED:\n${instruction}`, `WHAT S.A.M. HOLDS:\n${ctx.text.slice(0, 9000)}`].join("\n\n");
  const r = await callClaudeResearch({ agent: "plan", personId: who.personId, entity: p.entity, system: REWORK, user, maxTokens: 16000, web: false, maxSearches: 0 });
  const raw = parseLenient(r.text);
  if (!raw) throw new Error("S.A.M. did not return the changes. Ask again.");
  const plan = sanitizePlan(mergeChanges(cur.plan, raw, cur.locked), ctx);
  if (!plan.tasks.length) throw new Error("S.A.M. returned an empty plan. Ask again.");
  const R = raw as { settled?: unknown; judged?: unknown };
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const openQ = cur.plan.questions, openA = cur.plan.assumptions, near = (a: string, list: string[]) => list.find((x) => x.trim().toLowerCase() === String(a ?? "").trim().toLowerCase());
  // only what was really open, word for word, and with an answer
  const settled: Settled[] = arr(R.settled).map((x) => ({ question: near(String(x.question), openQ) ?? "", answer: String(x.answer ?? "").trim(), from: String(x.from ?? "").trim() || undefined })).filter((x) => x.question && x.answer).slice(0, 12);
  const judged: Judged[] = arr(R.judged).map((x) => ({ assumption: near(String(x.assumption), openA) ?? "", verdict: (["confirmed", "rejected", "changed"].includes(String(x.verdict)) ? x.verdict : "") as Judged["verdict"], text: String(x.text ?? "").trim() || undefined, from: String(x.from ?? "").trim() || undefined })).filter((x) => x.assumption && x.verdict).slice(0, 12);
  return { plan, model: r.model, settled, judged };
}
