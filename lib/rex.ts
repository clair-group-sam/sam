/* 16/12/2026 (Guillaume) · the lessons learned of a project, drafted by S.A.M. from its data when it closes: planned against actual,
 * what slipped, how long each authority took, the answers that changed the plan, the risks, the tasks the plan had not foreseen.
 * The owner corrects and validates it; it then feeds the next plans and the template. Pure: tested in tests/. */
export type RTask = { id: string; title: string; status: string; days: number | null; started_at: string | null; done_at: string | null; created_at?: string | null;
  link_kind: string | null; sent_at?: string | null; answer?: string | null; answered_at?: string | null; not_needed_reason?: string | null; kind?: string | null; owner_role: string | null };
const d = (x: string) => Math.round(new Date(x.slice(0, 10) + "T00:00:00Z").getTime() / 86400000);
const between = (a: string, b: string) => Math.max(0, d(b) - d(a));
const fr = (x: string) => `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`;
const short = (x: string, n = 140) => (x.length > n ? x.slice(0, n - 1) + "…" : x);

export function draftRex(input: { title: string; started_at: string; created_at: string; target: string | null; end: string; tasks: RTask[]; authorityOf: (t: RTask) => string;
  askLike: (t: RTask) => boolean; closedRisks: { r: string; why: string }[]; openRisks: string[]; exchanges?: { authority: string; subject: string; answer: string | null; at: string; answered_at: string | null }[] }): string {
  const { tasks } = input; const out: string[] = [];
  const counted = tasks.filter((t) => t.status !== "not_needed"); const done = counted.filter((t) => t.status === "done");
  out.push(`PLANNED AGAINST ACTUAL`);
  out.push(`- Started ${fr(input.started_at)}, ended ${fr(input.end)}${input.target ? `, target ${fr(input.target)} (${d(input.end) > d(input.target) ? `${between(input.target, input.end)} days late` : "met"})` : ""}; ${done.length} of ${counted.length} tasks done, ${tasks.length - counted.length} not needed.`);
  const slip = done.filter((t) => t.days && t.started_at && t.done_at && between(t.started_at, t.done_at) >= Math.max(t.days * 1.5, t.days + 3))
    .map((t) => ({ t, real: between(t.started_at!, t.done_at!) })).sort((a, b) => b.real - b.t.days! - (a.real - a.t.days!)).slice(0, 8);
  if (slip.length) { out.push("", "WHAT TOOK LONGER THAN PLANNED"); for (const x of slip) out.push(`- ${x.t.title}: ${x.real} days for ${x.t.days} planned (${x.t.owner_role ?? "no post"}).`); }
  const apps = tasks.filter((t) => t.link_kind === "authority_file" && t.status === "done" && t.sent_at && t.done_at);
  if (apps.length) {
    out.push("", "AUTHORITIES: FROM SENDING TO APPROVAL");
    const by = new Map<string, { t: RTask; n: number }[]>(); for (const t of apps) { const k = input.authorityOf(t); by.set(k, [...(by.get(k) ?? []), { t, n: between(t.sent_at!, t.done_at!) }]); }
    for (const [k, l] of by) { const avg = Math.round(l.reduce((s, x) => s + x.n, 0) / l.length);
      out.push(`- ${k}: ${avg} days on average (${l.map((x) => `${short(x.t.title, 50)} ${x.n} d`).join("; ")}).`); }
  }
  const answers = [...tasks.filter((t) => input.askLike(t) && t.answer).map((t) => ({ q: t.title, a: t.answer!, at: t.answered_at ?? t.done_at ?? "" })),
    ...(input.exchanges ?? []).filter((e) => e.answer).map((e) => ({ q: `${e.authority}: ${e.subject}`, a: e.answer!, at: e.answered_at ?? e.at }))];
  if (answers.length) { out.push("", "ANSWERS THAT CHANGED THE PLAN"); for (const x of answers.slice(0, 10)) out.push(`- ${short(x.q, 90)}${x.at ? ` (${fr(x.at)})` : ""}: ${short(x.a)}`); }
  if (input.closedRisks.length || input.openRisks.length) {
    out.push("", "RISKS");
    for (const r of input.closedRisks) out.push(`- Closed: ${r.r}${r.why ? ` (${r.why})` : ""}.`);
    for (const r of input.openRisks) out.push(`- Still open at the end: ${r}. Did it happen?`);
  }
  const added = tasks.filter((t) => t.created_at && d(t.created_at) - d(input.created_at) >= 2 && !t.title.startsWith("Prepare and file"));
  if (added.length) { out.push("", "NOT FORESEEN IN THE FIRST PLAN (added during the project)"); for (const t of added.slice(0, 12)) out.push(`- ${t.title}`); }
  const nn = tasks.filter((t) => t.status === "not_needed");
  if (nn.length) { out.push("", "PLANNED BUT NOT NEEDED"); for (const t of nn.slice(0, 10)) out.push(`- ${t.title}${t.not_needed_reason ? `: ${short(t.not_needed_reason, 100)}` : ""}`); }
  out.push("", "TO DO DIFFERENTLY NEXT TIME", "- (to write)");
  return out.join("\n");
}
/** The registration of the source project replaced by the new one in a title (« T7-AVG », « T7AVG »). */
export function swapReg(text: string, from: string | null | undefined, to: string | null | undefined): string {
  if (!from || !to || from === to) return text;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(esc(from), "g"), to).replace(new RegExp(esc(from.replace(/-/g, "")), "g"), to.replace(/-/g, ""));
}
