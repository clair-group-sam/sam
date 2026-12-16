/* PRJ-06 (11/12/2026, Guillaume) · the type of a project task, shown as a coloured tag before its title and used as a filter.
 * Given by S.A.M. when it plans; for tasks without one, read from the linked object and the first words of the title. Pure, tested. */
export type TaskKind = "document" | "application" | "contract" | "ask" | "training" | "aircraft" | "risk" | "decision" | "other";
export const TASK_KINDS: TaskKind[] = ["document", "application", "contract", "ask", "training", "aircraft", "risk", "decision", "other"];
// colours: none of them red, amber or green (those are the state of the task)
export const TASK_KIND: Record<TaskKind, { label: string; color: string }> = {
  document: { label: "Document", color: "#1f5fae" }, application: { label: "Application", color: "#6d3fa3" }, contract: { label: "Contract", color: "#7a5230" },
  ask: { label: "Ask", color: "#0b7a80" }, training: { label: "Training", color: "#3f4fb0" }, aircraft: { label: "Aircraft", color: "#2e4057" },
  risk: { label: "Risk / MOC", color: "#a5327c" }, decision: { label: "Decision", color: "#0d2a3f" }, other: { label: "Other", color: "#6b7a86" },
};
export const isKind = (v: unknown): v is TaskKind => typeof v === "string" && (TASK_KINDS as string[]).includes(v);
export function guessKind(t: { title: string; link_kind?: string | null; kind?: string | null }): TaskKind {
  if (isKind(t.kind)) return t.kind;
  if (t.link_kind === "manual") return "document";
  if (t.link_kind === "moc") return "risk";
  if (t.link_kind === "authority_file") return "application";
  const x = t.title.trim();
  if (/^ask\b/i.test(x) || /^(get|obtain|request)\b.*\b(confirm\w*|answer|written|whether|lead time)\b/i.test(x)) return "ask";
  if (/^file\b.*\b(approvals?|applications?|declaration|notification)\b/i.test(x)) return "application";
  if (/^(decide|confirm go|choose|arbitrate|approve the (plan|budget|scope))\b|\bgo\s*\/\s*no[- ]go\b|\brelease\b.*\bfor (its )?first\b/i.test(x)) return "decision";
  if (/\b(contract|agreement|sign|order|subscri\w*|insurance|lease|purchase|quotation)\b/i.test(x)) return "contract";
  if (/\b(train\w*|qualif\w*|type rating|rating|licen[cs]e|validation|LIFUS|line check|course|instructor)\b/i.test(x)) return "training";
  if (/\b(risk|hazard|MOC|management of change|safety assessment)\b/i.test(x)) return "risk";
  if (/\bSM ?\d{1,3}[A-Z]?\b/.test(x)) return "application"; // a step of a San Marino form
  if (/\b(manual|procedure|OM-[A-D]|MSM|CAME|MOE|MEL|AMP|checklist|revis\w*|publish)\b/i.test(x)) return "document";
  if (/\b(application|dossier|form[s]?|evidence|assemble|file the)\b/i.test(x)) return "application";
  if (/\b(aircraft|inspection|equipment|install\w*|ELT|radio|weigh\w*|survey|tech(nical)? log|EFB|S\/N|documentation|ferry|first flight|fly)\b/i.test(x)) return "aircraft";
  if (t.link_kind === "certificate") return "aircraft";
  return "other";
}

/* 16/12/2026 (Guillaume, 9HMAF) · a decision or a question is not « done » like other work: what was decided, or the answer found,
 * is what the project needs. Such a task is closed with its outcome, and S.A.M. then proposes what it changes (nothing applied
 * without the owner). « answer »: an Ask, or a task worded as a question (« Check whether… », « …? »). */
export type Outcome = "decision" | "answer";
const QUESTION = /^(check|confirm|determine|verify|assess|find out|establish|clarify|evaluate|see)\b[^.]*\b(whether|if)\b|\?\s*$/i;
export function outcomeOf(t: { title: string; link_kind?: string | null; kind?: string | null; for_app?: string | null }): Outcome | null {
  if (t.for_app || t.link_kind) return null; // a form, its filing task, a task bound to an object: their object is their outcome
  const k = guessKind(t);
  if (k === "decision") return "decision";
  if (k === "ask" || QUESTION.test(t.title.trim())) return "answer";
  return null;
}
export const OUTCOME_TEXT: Record<Outcome, { label: string; placeholder: string; missing: string; done: string }> = {
  decision: { label: "The decision taken", placeholder: "e.g. Go: the aircraft enters the AOC as Same Type; the MEL of 9H-SOC is reused", missing: "This task is a decision: write what was decided. S.A.M. then proposes what it changes in the project.", done: "Done, with this decision" },
  answer: { label: "The answer", placeholder: "e.g. Yes: OM-A 8.1 needs a paragraph on the XRS; no change to the MSM", missing: "This task is a question: write the answer. S.A.M. then proposes what it changes in the project.", done: "Done, with this answer" },
};
