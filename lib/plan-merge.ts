/* PRJ-04 · rework of a project by S.A.M. in the form of changes (add / change / drop) merged into the plan as it stands, instead
 * of the whole plan written again: the answer stays short whatever the size of the project. Pure functions, tested in tests/. */
import type { Plan, PlanTask } from "./project-plan";

/** 14/12 · the same, saying whether the answer was cut (repaired): the caller then asks for the rest instead of keeping half a plan. */
export function parseLenientInfo(text: string): { value: unknown; cut: boolean } {
  const start = text.indexOf("{"); if (start < 0) return { value: null, cut: false };
  const s = text.slice(start);
  try { return { value: JSON.parse(s.slice(0, s.lastIndexOf("}") + 1)), cut: false }; } catch { /* cut */ }
  return { value: parseLenient(text), cut: true };
}
/** JSON.parse, and when the answer was cut, the longest valid beginning closed properly. null when nothing can be read. */
export function parseLenient(text: string): unknown {
  const start = text.indexOf("{"); if (start < 0) return null;
  const s = text.slice(start);
  try { const end = s.lastIndexOf("}"); return JSON.parse(s.slice(0, end + 1)); } catch { /* cut: repair below */ }
  const stack: string[] = []; let str = false, esc = false, cut = -1; let cutStack: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === "{" || c === "[") stack.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") { stack.pop(); if (stack.length) { cut = i + 1; cutStack = [...stack]; } else return safe(s.slice(0, i + 1)); }
  }
  if (cut < 0) return null;
  return safe(s.slice(0, cut).replace(/,\s*$/, "") + cutStack.reverse().join(""));
}
const safe = (x: string) => { try { return JSON.parse(x); } catch { return null; } };

export type Reason = { because: string; asked: boolean };
type Keyed = { key?: string; because?: string; asked?: boolean };
/** 14/12 · why S.A.M. proposes each change, and whether it follows from what the owner asked or answered (asked) or not (a suggestion). */
export function reasonsOf(raw: unknown): Map<string, Reason> {
  const c = (raw ?? {}) as { add?: Keyed[]; change?: Keyed[]; drop?: (string | Keyed)[] }; const out = new Map<string, Reason>();
  const put = (k: unknown, x: Keyed | undefined) => { if (typeof k === "string" && k) out.set(k, { because: String(x?.because ?? "").trim().slice(0, 300), asked: x?.asked !== false }); };
  for (const x of c.add ?? []) put(x?.key, x); for (const x of c.change ?? []) put(x?.key, x);
  for (const x of c.drop ?? []) typeof x === "string" ? put(x, undefined) : put(x?.key, x);
  return out;
}
/** 14/12 · several answers of S.A.M. (one cut, then its continuation) merged into one set of changes. */
export function mergeChangeSets(a: unknown, b: unknown): Record<string, unknown> {
  const A = (a ?? {}) as Record<string, unknown>, B = (b ?? {}) as Record<string, unknown>; const out: Record<string, unknown> = { ...A };
  for (const k of ["add", "change", "drop", "settled", "judged", "closed_risks", "tasks", "phases"]) { const x = Array.isArray(A[k]) ? (A[k] as unknown[]) : [], y = Array.isArray(B[k]) ? (B[k] as unknown[]) : []; if (!x.length && !y.length) continue;
    // a continuation that repeats an item (same key) does not double it: the first one stays
    const seen = new Set<string>(); out[k] = [...x, ...y].filter((v) => { const key = typeof v === "string" ? v : String((v as { key?: string; question?: string; assumption?: string; risk?: string })?.key ?? (v as { question?: string })?.question ?? (v as { assumption?: string })?.assumption ?? (v as { risk?: string })?.risk ?? ""); if (!key) return true; if (seen.has(key)) return false; seen.add(key); return true; }); }
  for (const k of ["summary", "questions", "assumptions", "risks"]) if (B[k] !== undefined && (A[k] === undefined || (Array.isArray(A[k]) && !(A[k] as unknown[]).length))) out[k] = B[k];
  return out;
}
export type Changes = { summary?: string; risks?: string[]; assumptions?: string[]; questions?: string[]; phases?: { key: string; label: string }[];
  add?: Partial<PlanTask>[]; change?: (Partial<PlanTask> & { key: string })[]; drop?: string[] };

/** The plan after the changes. Tasks in `locked` are never changed nor dropped. The result still goes through sanitizePlan. */
/** wording: tasks whose title, detail or linked object the owner corrected by hand keep them (14/12): only their other fields may change. */
export function mergeChanges(cur: Plan, raw: unknown, locked: Set<string>, wording: Set<string> = new Set()): Plan {
  const c = (raw ?? {}) as Changes; const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  const drop = new Set(arr<string | Keyed>(c.drop).map((x) => (typeof x === "string" ? x : String(x?.key ?? ""))).filter((k) => k && !locked.has(k)));
  // 14/12 · a task started or done keeps everything, except its "after" when the owner asks for it (T7-AVG: MEL draft after the MMEL comparison)
  const changes = new Map(arr<Partial<PlanTask> & Keyed & { key: string }>(c.change).filter((x) => x && typeof x.key === "string" && (!locked.has(x.key) || (x.asked !== false && Array.isArray(x.deps)))).map((x) => [x.key, x]));
  const FIELDS = ["title", "detail", "owner_role", "days", "phase", "deps", "basis", "kind"] as const;
  const tasks: PlanTask[] = cur.tasks.filter((t) => !drop.has(t.key)).map((t) => {
    const x = changes.get(t.key); if (!x) return t;
    const n: PlanTask = { ...t }; if (locked.has(t.key)) { n.deps = (x.deps ?? t.deps ?? []).map(String); return n; }
    for (const f of FIELDS) { if (wording.has(t.key) && (f === "title" || f === "detail")) continue; if (x[f] !== undefined && x[f] !== null) (n as Record<string, unknown>)[f] = x[f]; }
    if (wording.has(t.key)) { n.link_kind = t.link_kind; n.link_ref = t.link_ref; }
    return n;
  });
  const have = new Set(tasks.map((t) => t.key));
  for (const a of arr<Partial<PlanTask>>(c.add)) { if (!a || !a.title) continue; let key = String(a.key || a.title); while (have.has(key)) key += "_"; have.add(key); tasks.push({ phase: cur.phases[0]?.key ?? "tasks", deps: [], ...a, key, title: String(a.title) } as PlanTask); }
  // a dropped task leaves the "after" of the others
  for (const t of tasks) t.deps = (t.deps ?? []).filter((d) => !drop.has(d));
  const phases = [...cur.phases]; for (const p of arr<{ key: string; label: string }>(c.phases)) if (p?.key && p?.label && !phases.some((x) => x.key === p.key)) phases.push({ key: String(p.key), label: String(p.label) });
  const list = (v: unknown, keep: string[]) => (Array.isArray(v) ? v.map(String) : keep);
  return { summary: typeof c.summary === "string" && c.summary.trim() ? c.summary : cur.summary, risks: list(c.risks, cur.risks), assumptions: list(c.assumptions, cur.assumptions), questions: list(c.questions, cur.questions), phases, tasks };
}
