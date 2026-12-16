/* 16/12/2026 (Guillaume, T7-AVG) · the data of « Authorities – Forms & Exchanges » for one project: one block per authority, its
 * forms (the applications of the project) by theme, its exchanges (Ask tasks addressed to it, and exchanges recorded by hand).
 * Used by the page of the project and by the export of one authority. Reads only. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dep, Project, Task, TaskFile } from "@/lib/projects";
import type { AuthorityFile, FileType } from "@/lib/authority";
import type { Authority } from "@/lib/claude-brief";
import { ENT } from "@/lib/nav";
import { authorityOf, plateOf } from "@/lib/app-plate";
import { guessKind } from "@/lib/task-kind";
import { appName } from "@/lib/filing";
import { THEMES, countersOf, exchangeAuthorities, exchangeStatus, orderAuthorities, stepOf, themeOf, twinsOf, type Counters, type ExStatus, type Step, type Theme } from "@/lib/authority-forms";

export type Exchange = { id: string; project_id: string; authority: string; link_id: string | null; at: string; subject: string; direction: "asked" | "received"; counterpart: string | null;
  status: "to_ask" | "asked" | "answered"; question: string | null; answer: string | null; answered_at: string | null; impacts: string[]; owner_role: string | null };
export type FormRow = { a: Task; plate: string; title: string; object: string | null; post: string; send: string | null; step: Step; theme: Theme; file: AuthorityFile | null; filing: Task | null;
  pieces: string[]; waits: Task[]; docs: TaskFile[]; twins: { id: string; authority: string }[]; type: FileType | undefined };
export type ExRow = { key: string; kind: "task" | "record"; date: string | null; subject: string; dir: "Asked" | "Received"; who: string | null; status: ExStatus; answer: string | null; question: string | null;
  task: Task | null; record: Exchange | null; others: string[]; impacts: Task[]; docs: TaskFile[]; owner: string | null };
export type Block = { code: string; auth: Authority | null; forms: { theme: Theme; rows: FormRow[] }[]; exchanges: ExRow[]; counters: Counters };

export function buildBoard(input: { p: Project; tasks: Task[]; deps: Dep[]; files: AuthorityFile[]; taskFiles: TaskFile[]; types: Map<string, FileType>; auths: Map<string, Authority>; exchanges: Exchange[];
  start: (t: Task) => string; filingOf: Map<string, Task> }): Block[] {
  const { p, tasks, deps, files, taskFiles, types, auths, exchanges, start, filingOf } = input;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const own = ENT[p.entity]?.auth ?? null;
  const apps = tasks.filter((t) => t.link_kind === "authority_file");
  const authOf = (a: Task) => authorityOf(a, files.find((f) => f.id === a.link_id)?.authority, own);
  const twins = twinsOf(apps.map((a) => ({ f: a, authority: authOf(a) })));
  const forms: (FormRow & { authority: string })[] = apps.map((a) => {
    const file = files.find((f) => f.id === a.link_id) ?? null; const filing = filingOf.get(a.id) ?? null; const authority = authOf(a);
    const { plate, name } = plateOf(a.title, a.link_ref ?? authority); const title = appName(a.title, a.link_ref ?? authority);
    const ty = a.link_ref ? types.get(a.link_ref) : undefined;
    return { authority, a, plate, title, object: name !== title ? name : null, post: a.owner_role ?? filing?.owner_role ?? "CMM", send: (file?.submitted_at ?? a.sent_at ?? (a.status === "not_needed" ? null : start(a)))?.slice(0, 10) ?? null,
      step: stepOf(a, file, filing), theme: themeOf(a), file, filing, pieces: (ty?.checklist ?? []).map((c) => c.label), type: ty,
      waits: deps.filter((d) => d.task_id === a.id && d.depends_on !== filing?.id).map((d) => byId.get(d.depends_on)).filter((x): x is Task => !!x && x.status !== "not_needed"),
      docs: taskFiles.filter((f) => f.task_id === a.id || (filing && f.task_id === filing.id)), twins: twins.get(a.id) ?? [] };
  });
  // the Ask tasks addressed to an authority are its exchanges; an Ask to two authorities is in both blocks
  const asks = tasks.filter((t) => guessKind(t) === "ask").map((t) => ({ t, to: exchangeAuthorities(t.title, t.detail) })).filter((x) => x.to.length);
  const present = [...new Set([...forms.map((f) => f.authority), ...asks.flatMap((x) => x.to), ...exchanges.map((e) => e.authority)])];
  const order = orderAuthorities(present, p.authority_order);
  return order.map((code) => {
    const auth = auths.get(code) ?? null;
    const mine = forms.filter((f) => f.authority === code);
    const groups = THEMES.map((theme) => ({ theme, rows: mine.filter((f) => f.theme === theme).sort((x, y) => Number(x.step === "Not needed") - Number(y.step === "Not needed") || (x.send ?? "9999").localeCompare(y.send ?? "9999")) })).filter((g) => g.rows.length);
    const ex: ExRow[] = [
      ...asks.filter((x) => x.to.includes(code)).map(({ t, to }): ExRow => ({ key: `t${t.id}`, kind: "task", date: (t.answered_at ?? (t.status === "done" ? t.done_at : null) ?? t.started_at ?? start(t))?.slice(0, 10) ?? null, subject: t.title, dir: "Asked",
        who: auth?.contact_name ?? null, status: exchangeStatus(t), answer: t.answer ?? (t.status === "done" ? t.note ?? null : null), question: t.detail ?? null, task: t, record: null, others: to.filter((x) => x !== code),
        impacts: deps.filter((d) => d.depends_on === t.id).map((d) => byId.get(d.task_id)).filter((x): x is Task => !!x), docs: taskFiles.filter((f) => f.task_id === t.id), owner: t.owner_role })),
      ...exchanges.filter((e) => e.authority === code).map((e): ExRow => ({ key: `e${e.id}`, kind: "record", date: (e.answered_at ?? e.at)?.slice(0, 10) ?? null, subject: e.subject, dir: e.direction === "received" ? "Received" : "Asked",
        who: e.counterpart ?? auth?.contact_name ?? null, status: e.status === "answered" ? "Answered" : e.status === "asked" ? "Asked" : "To ask", answer: e.answer, question: e.question, task: null, record: e,
        others: exchanges.filter((x) => x.id !== e.id && (x.link_id === e.id || e.link_id === x.id || (!!e.link_id && x.link_id === e.link_id))).map((x) => x.authority),
        impacts: e.impacts.map((i) => byId.get(i)).filter((x): x is Task => !!x), docs: taskFiles.filter((f) => (f as TaskFile & { exchange_id?: string | null }).exchange_id === e.id), owner: e.owner_role })),
    ].sort((x, y) => Number(x.status === "Answered") - Number(y.status === "Answered") || (y.date ?? "").localeCompare(x.date ?? ""));
    return { code, auth, forms: groups, exchanges: ex, counters: countersOf(mine.map((f) => ({ step: f.step, due: f.send })), ex) };
  });
}
export async function loadExchanges(db: SupabaseClient, projectId: string): Promise<Exchange[]> {
  const { data } = await db.from("project_exchanges").select("*").eq("project_id", projectId).order("at");
  return (data ?? []) as Exchange[];
}
