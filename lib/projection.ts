/* PRJ · the projected dates of a project. Pure (no import but types): tested in tests/.
 * 16/12 (Guillaume, 9HMAF) · the chain the end of a project follows: tasks → « Prepare and file » (its days = the preparation) →
 * the form (its days = the authority lead time, from the day it is sent) → the tasks that wait for the decision. */
import type { Dep, Task } from "@/lib/projects";
const today = () => new Date().toISOString().slice(0, 10);
function addDays(d: string, n: number): string { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }

/**
 * Projected dates: a task starts when all its dependencies are done (their done date, else their projected end), or at the
 * project start; it ends `days` later. A due date set by hand wins. Returns per task: start, end, late, blocking (open deps).
 */
export type Projection = { start: string; end: string; late: boolean; openDeps: string[]; critical: boolean };
export function project(tasks: Task[], deps: Dep[], startedAt: string): Map<string, Projection> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const depsOf = new Map<string, string[]>();
  for (const d of deps) depsOf.set(d.task_id, [...(depsOf.get(d.task_id) ?? []), d.depends_on]);
  const out = new Map<string, Projection>();
  const t0 = today();
  const visiting = new Set<string>();
  const visit = (id: string): Projection => {
    const got = out.get(id); if (got) return got;
    const t = byId.get(id)!;
    if (visiting.has(id)) { const p = { start: startedAt, end: startedAt, late: false, openDeps: [], critical: false }; out.set(id, p); return p; } // cycle guard
    visiting.add(id);
    let start = startedAt; const openDeps: string[] = [];
    for (const dId of depsOf.get(id) ?? []) {
      const d = byId.get(dId); if (!d) continue;
      const dp = visit(dId);
      const dEnd = d.status === "done" ? (d.done_at ?? dp.end) : d.status === "not_needed" ? startedAt : dp.end;
      if (dEnd > start) start = dEnd;
      if (d.status !== "done" && d.status !== "not_needed") openDeps.push(dId);
    }
    if (t.started_at && t.started_at < start) start = t.started_at;
    // FB-016 · a task nobody has started yet cannot be late by projection alone: its projected start slides to today.
    // "Late" then means: a due date set by hand has passed, or a task that WAS started has run past its duration.
    if (t.status === "todo" && !t.started_at && !openDeps.length && start < t0) start = t0;
    const end = t.status === "done" ? (t.done_at ?? start) : t.due ?? addDays(start, Math.max(0, t.days ?? 1));
    const late = t.status !== "done" && t.status !== "not_needed" && end < t0;
    const p = { start, end, late, openDeps, critical: false };
    out.set(id, p); visiting.delete(id);
    return p;
  };
  for (const t of tasks) visit(t.id);
  // critical path: the open task(s) ending last, and their chain of dependencies
  const open = tasks.filter((t) => t.status !== "done" && t.status !== "not_needed");
  const lastEnd = open.reduce((m, t) => (out.get(t.id)!.end > m ? out.get(t.id)!.end : m), "");
  const mark = (id: string) => { const p = out.get(id); if (!p || p.critical) return; p.critical = true; const t = byId.get(id)!; const ds = (depsOf.get(id) ?? []).filter((d) => byId.get(d) && byId.get(d)!.status !== "done" && byId.get(d)!.status !== "not_needed"); let best: string | null = null; for (const d of ds) if (!best || out.get(d)!.end > out.get(best)!.end) best = d; if (best) mark(best); void t; };
  for (const t of open) if (out.get(t.id)!.end === lastEnd) mark(t.id);
  return out;
}
export function projectedEnd(tasks: Task[], proj: Map<string, Projection>): string | null {
  let m: string | null = null;
  for (const t of tasks) if (t.status !== "done" && t.status !== "not_needed") { const e = proj.get(t.id)?.end ?? null; if (e && (!m || e > m)) m = e; }
  return m;
}
