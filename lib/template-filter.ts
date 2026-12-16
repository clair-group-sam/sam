/* 16/12/2026 (Guillaume) · one bank of templates shared by Astonjet Ltd (ASJMT, Malta) and Astonjet SAS (ASJFR, France); a task can be
 * marked for some AOCs only (no CAMO in France: CAME, AMP, Part-CAMO tasks are ASJMT only). When a project is opened, the tasks of the
 * other AOCs are left out and what waited for them waits for what they waited for. Astonfly (ASFFR) and Astontec (ASTFR) have their own
 * templates (the « entities » of the template). Pure: tested in tests/. */
export type FT = { key: string; deps?: string[]; entities?: string[] };
export function tasksFor<T extends FT>(tasks: T[], entity: string): T[] {
  const off = new Set(tasks.filter((t) => t.entities?.length && !t.entities.includes(entity)).map((t) => t.key));
  if (!off.size) return tasks;
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const resolve = (k: string, seen = new Set<string>()): string[] => {
    if (!off.has(k)) return [k];
    if (seen.has(k)) return []; seen.add(k);
    return (byKey.get(k)?.deps ?? []).flatMap((d) => resolve(d, seen));
  };
  return tasks.filter((t) => !off.has(t.key)).map((t) => ({ ...t, deps: [...new Set((t.deps ?? []).flatMap((d) => resolve(d)))] }));
}
