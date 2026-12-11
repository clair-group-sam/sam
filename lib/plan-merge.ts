/* PRJ-04 · rework of a project by S.A.M. in the form of changes (add / change / drop) merged into the plan as it stands, instead
 * of the whole plan written again: the answer stays short whatever the size of the project. Pure functions, tested in tests/. */
import type { Plan, PlanTask } from "./project-plan";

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

export type Changes = { summary?: string; risks?: string[]; assumptions?: string[]; questions?: string[]; phases?: { key: string; label: string }[];
  add?: Partial<PlanTask>[]; change?: (Partial<PlanTask> & { key: string })[]; drop?: string[] };

/** The plan after the changes. Tasks in `locked` are never changed nor dropped. The result still goes through sanitizePlan. */
export function mergeChanges(cur: Plan, raw: unknown, locked: Set<string>): Plan {
  const c = (raw ?? {}) as Changes; const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  const drop = new Set(arr<string>(c.drop).map(String).filter((k) => !locked.has(k)));
  const changes = new Map(arr<Partial<PlanTask> & { key: string }>(c.change).filter((x) => x && typeof x.key === "string" && !locked.has(x.key)).map((x) => [x.key, x]));
  const FIELDS = ["title", "detail", "owner_role", "days", "phase", "deps", "basis", "kind"] as const;
  const tasks: PlanTask[] = cur.tasks.filter((t) => !drop.has(t.key)).map((t) => {
    const x = changes.get(t.key); if (!x) return t;
    const n: PlanTask = { ...t }; for (const f of FIELDS) if (x[f] !== undefined && x[f] !== null) (n as Record<string, unknown>)[f] = x[f];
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
