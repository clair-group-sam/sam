/* PRJ · the summary written when a project is created from a plan of S.A.M. holds the plan's assumptions, risks and decisions as
 * labelled paragraphs ("Decisions: …", one per line). This reads them back, and writes one line again when the owner answers a
 * decision or gives a verdict on an assumption on the page of the project (10/12, Guillaume). The answer is a record: it changes
 * no task. */
export type Brief = { summary: string[]; assumptions: string[]; risks: string[]; decisions: string[] };
type Key = "assumptions" | "risks" | "decisions";
const HEAD = /^\s*(Assumptions|Risks|Decisions)\s*:\s*([\s\S]+)$/;
const lines = (k: Key, body: string) => (body.includes("\n") ? body.split(/\n+/) : k === "assumptions" ? body.split(/(?<=\])\s+(?=\S)/) : k === "decisions" ? body.split(/(?<=\(open\))\s+(?=\S)/) : [body]).map((x) => x.trim()).filter(Boolean);
export function brief(d: string): Brief {
  const out: Brief = { summary: [], assumptions: [], risks: [], decisions: [] };
  for (const part of d.split(/\n\s*\n/)) {
    const m = part.match(HEAD);
    if (!m) { if (part.trim()) out.summary.push(part.trim()); continue; }
    const k = m[1].toLowerCase() as Key; out[k] = lines(k, m[2].trim());
  }
  return out;
}
export const decisionOf = (x: string) => { const open = /\(open\)\s*$/.test(x); const [q, a] = open ? [x.replace(/\s*\(open\)\s*$/, ""), ""] : x.split(/\s+→\s+/, 2); return { q: q ?? x, a: a ?? "", open }; };
export const assumptionOf = (x: string) => { const m = x.match(/^([\s\S]*?)\s*\[([^\]]*)\]\s*$/); return { a: m ? m[1] : x, v: m?.[2] ?? "" }; };
const flat = (t: string) => t.replace(/[\r\n]+/g, " ").replace(/→/g, "-").replace(/[\[\]]/g, "").trim();
/** The summary with line `i` of the decisions answered (empty answer = open again). null when there is no such line. */
export function answerDecision(d: string, i: number, answer: string): string | null {
  return rewrite(d, "decisions", i, (x) => { const { q } = decisionOf(x); const a = flat(answer).slice(0, 300); return a ? `${q} → ${a}` : `${q} (open)`; });
}
/** The summary with a verdict on line `i` of the assumptions: confirmed, rejected, changed (with what is true), or not reviewed again. */
export function judgeAssumption(d: string, i: number, verdict: string, text: string): string | null {
  const t = flat(text).slice(0, 300);
  const v = verdict === "ok" ? "confirmed" : verdict === "no" ? `rejected${t ? `: ${t}` : ""}` : verdict === "change" ? `changed${t ? `: ${t}` : ""}` : "not reviewed";
  return rewrite(d, "assumptions", i, (x) => `${assumptionOf(x).a} [${v}]`);
}
function rewrite(d: string, k: Key, i: number, f: (line: string) => string): string | null {
  let done = false;
  const parts = d.split(/\n\s*\n/).map((part) => {
    const m = part.match(HEAD); if (!m || m[1].toLowerCase() !== k || done) return part;
    const L = lines(k, m[2].trim()); if (i < 0 || i >= L.length) return part;
    L[i] = f(L[i]); done = true; return `${m[1]}: ${L.join("\n")}`;
  });
  return done ? parts.join("\n\n") : null;
}

export type Settled = { question: string; answer: string; from?: string };
export type Judged = { assumption: string; verdict: "confirmed" | "rejected" | "changed"; text?: string; from?: string };
const same = (a: string, b: string) => flat(a).toLowerCase() === flat(b).toLowerCase();
/** The summary after a rework: what the owner already settled stays as a record; what S.A.M. settled from an answer (a task "Ask"
 *  closed with its answer) joins the record with its source; what is still open is what S.A.M. still asks. */
export function mergeBrief(d: string, next: { summary: string; questions: string[]; assumptions: string[]; risks: string[] }, settled: Settled[] = [], judged: Judged[] = []): string {
  const b = brief(d);
  const kept = b.decisions.filter((x) => !decisionOf(x).open);
  for (const s of settled) if (s.question && s.answer && !kept.some((x) => same(decisionOf(x).q, s.question))) kept.push(`${flat(s.question)} → ${flat(s.answer).slice(0, 300)}${s.from ? ` (from ${flat(s.from).slice(0, 80)})` : ""}`);
  const done = b.assumptions.filter((x) => { const v = assumptionOf(x).v; return !!v && !/^not reviewed/i.test(v); });
  for (const j of judged) if (j.assumption && !done.some((x) => same(assumptionOf(x).a, j.assumption))) done.push(`${flat(j.assumption)} [${j.verdict}${j.text ? `: ${flat(j.text).slice(0, 300)}` : ""}${j.from ? ` (from ${flat(j.from).slice(0, 80)})` : ""}]`);
  const decisions = [...kept, ...next.questions.filter((q) => !kept.some((x) => same(decisionOf(x).q, q))).map((q) => `${flat(q)} (open)`)];
  const assumptions = [...done, ...next.assumptions.filter((a) => !done.some((x) => same(assumptionOf(x).a, a))).map((a) => `${flat(a)} [not reviewed]`)];
  return [next.summary || b.summary.join("\n\n"), assumptions.length ? `Assumptions: ${assumptions.join("\n")}` : "", next.risks.length ? `Risks: ${next.risks.join("\n")}` : "", decisions.length ? `Decisions: ${decisions.join("\n")}` : ""].filter(Boolean).join("\n\n");
}
