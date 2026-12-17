/* PRJ-07 (17/12, Guillaume, 9HMAF) · « Ask S.A.M. » on a decision or a question of a project. S.A.M. answers from the texts it
 * holds (Easy Access Rules loaded, published manuals of the entity) and says so when no text settles it: an internal decision
 * is never answered for the organisation. Pure part: what is asked of the model and how its answers are read. */
export type Verdict = "rules" | "depends" | "internal" | "no_text";
export type Cite = { kind: "rule" | "manual" | "practice"; ref: string; title: string; quote: string; href: string | null; version?: string | null };
export type Analysis = { id?: string; project_id: string; task_id: string | null; subject: string; question: string; verdict: Verdict; answer: string; reasoning: string; missing: string; cites: Cite[]; searched: { rules: number; manuals: number; practice?: number; codes: string[]; words?: string[] }; model: string | null; asked_by?: string | null; created_at: string };
export type Source = { id: string; kind: "rule" | "manual" | "practice"; ref: string; title: string; text: string; href: string | null; version?: string | null };

export const VERDICT_LABEL: Record<Verdict, string> = { rules: "What S.A.M. holds answers", depends: "Depends on a fact to check", internal: "Internal decision", no_text: "Text not held by S.A.M." };
/** The question as a key: the same decision is found again whatever its spaces, case or its « (open) » mark. */
export const subjectOf = (q: string) => q.replace(/\s*\(open\)\s*$/i, "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 400);

export const SCOUT_SYSTEM = `You prepare a regulatory analysis for an aviation organisation (EASA rules). You do NOT answer the question. You say where the answer would be found.
- "nature": "regulatory" when a rule (implementing rule, AMC, GM) or a procedure of the organisation's manuals settles or frames the question; "internal" when it is a choice or a fact of the organisation that no text can give (how many, who, when, which supplier, a budget, a preference); "mixed" when texts frame it and a fact of the organisation is also needed.
- "codes": the EASA rule codes to read, without AMC/GM prefix (e.g. "ORO.GEN.130", "CAMO.A.130", "SPA.LVO.100"), at most 8, only codes you are sure exist. Empty when none.
- "words": 2 to 6 precise search words or short terms for the organisation's manuals (e.g. "prior approval", "notification", "FDM"), no filler words.
- "why": one sentence, plain words.
Answer ONLY with a JSON object: {"nature": "...", "codes": ["..."], "words": ["..."], "why": "..."}`;

export const ANSWER_SYSTEM = `You are S.A.M., the compliance assistant of an aviation organisation. A person asks for your analysis of a question of a project. They decide; you inform.
Rules, without exception:
- Use ONLY the SOURCES given: RULE (official rule texts as loaded in S.A.M.), MANUAL (passages of the organisation's published manuals) and PRACTICE (how the organisation files with its authority: the forms of this project and what each is sent with, the kinds of application with their checklist, the applications already filed). Never use outside knowledge, never invent a rule, a reference, a delay or a practice of an authority.
- A question about HOW or WITH WHAT something is sent to the authority is first a question of PRACTICE: when the project or the earlier applications show that a document goes inside a wider application (for example a manual revised for an aircraft sent within the application that adds the aircraft), say so plainly and say that no separate application is then needed, unless a RULE or MANUAL source says otherwise.
- "verdict":
  "rules" when the sources answer the question fully;
  "depends" when the sources frame the question but the answer needs a fact they do not give (say which fact, and where to find it);
  "internal" when no text settles it because it is a choice or a fact of the organisation;
  "no_text" when a text should settle it but it is not among the sources.
- "answer": only for "rules": one statement of at most 250 characters, ready to be recorded as the answer. Empty otherwise.
- "reasoning": at most 110 words, plain words, each step tied to a source id.
- "missing": for "depends": the fact to check and where; for "internal": what the sources still impose, if anything, else empty; for "no_text": the text that is missing.
- "cites": the 1 to 5 sources that carry the answer, by id, each with one short verbatim quote (at most 25 words). No cite for a source you did not use.
- Write in English. No emoji. No dash used as punctuation.
Answer ONLY with a JSON object: {"verdict": "...", "answer": "...", "reasoning": "...", "missing": "...", "cites": [{"id": "R1", "quote": "..."}]}`;

/** The JSON object of an answer, also when it is wrapped in a code fence or cut before its end (the cut part is dropped). */
export function obj(text: string): Record<string, unknown> {
  const a = text.indexOf("{"); if (a < 0) return {};
  const body = text.slice(a); const z = body.lastIndexOf("}");
  for (const cand of [z >= 0 ? body.slice(0, z + 1) : "", ...['"}]}', '}]}', ']}', '"}', '}', '"]}'].map((tail) => body.replace(/,\s*$/, "") + tail), z >= 0 ? body.slice(0, z + 1) + "]}" : ""]) {
    if (!cand) continue; try { const j = JSON.parse(cand) as unknown; if (j && typeof j === "object" && !Array.isArray(j)) return j as Record<string, unknown>; } catch { /* next */ }
  }
  return {};
}
const str = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
const CODE = /^(?:[A-Z]{2,5}(?:\.[A-Z0-9]{1,5}){1,4}|(?:M|T|ML|145|147|66|21)\.[AB]\.\d{2,4}[A-Z]?)$/;

/** What the first call says: where to look. Anything malformed is dropped, never guessed. */
export function parseScout(text: string): { nature: "regulatory" | "internal" | "mixed"; codes: string[]; words: string[]; why: string } {
  const j = obj(text);
  const nature = j.nature === "internal" || j.nature === "mixed" ? j.nature : "regulatory";
  const codes = [...new Set((Array.isArray(j.codes) ? j.codes : []).map((c) => str(c, 40).toUpperCase().replace(/^(AMC|GM|CS)\d*\s+(TO\s+)?/, "").replace(/\(.*$/, "")).filter((c) => CODE.test(c)))].slice(0, 8);
  const words = [...new Set((Array.isArray(j.words) ? j.words : []).map((w) => str(w, 40).toLowerCase()).filter((w) => w.length >= 3))].slice(0, 6);
  return { nature, codes, words, why: str(j.why, 300) };
}

/** What the second call says, held to the sources it was given: a cite of an unknown source is dropped; « the texts answer »
 *  without a single cite left is not accepted as such. */
export function parseAnswer(text: string, sources: Source[]): { verdict: Verdict; answer: string; reasoning: string; missing: string; cites: Cite[]; read: boolean } {
  const j = obj(text); const read = typeof j.verdict === "string" && (typeof j.reasoning === "string" || typeof j.missing === "string"); const by = new Map(sources.map((s) => [s.id.toUpperCase(), s])); const seen = new Set<string>();
  const cites: Cite[] = [];
  for (const c of (Array.isArray(j.cites) ? j.cites : []) as { id?: unknown; quote?: unknown }[]) {
    const s = by.get(str(c?.id, 12).toUpperCase().replace(/[\[\]]/g, "")); if (!s || seen.has(s.id)) continue; seen.add(s.id);
    cites.push({ kind: s.kind, ref: s.ref, title: s.title, quote: str(c?.quote, 260), href: s.href, version: s.version ?? null });
    if (cites.length >= 6) break;
  }
  let verdict: Verdict = j.verdict === "rules" || j.verdict === "depends" || j.verdict === "internal" || j.verdict === "no_text" ? j.verdict : "no_text";
  let missing = str(j.missing, 500);
  if (verdict === "rules" && !cites.length) { verdict = "depends"; missing = missing || "S.A.M. could not point to the passage it relies on: read the texts before you answer."; }
  // the reader does not know « R2 » or « M3 »: each id becomes the reference it stands for
  const named = (t: string) => t.replace(/\[?\b([RMP]\d{1,2})\b\]?/g, (m, id: string) => by.get(id)?.ref ?? m);
  return { verdict, answer: verdict === "rules" ? named(str(j.answer, 280)) : "", reasoning: named(str(j.reasoning, 900)), missing: named(missing), cites, read };
}

/** The sources as the model reads them, within a budget; the rule itself before its AMC and GM, the manuals after. */
export function sourcesBlock(sources: Source[], maxChars = 45000): { text: string; used: Source[] } {
  const used: Source[] = []; let n = 0; const out: string[] = [];
  for (const s of sources) { const b = `[${s.id}] ${s.kind === "rule" ? "RULE" : s.kind === "manual" ? "MANUAL" : "PRACTICE"} · ${s.ref}${s.title ? ", " + s.title : ""}${s.version ? ` (${s.version})` : ""}\n${s.text}`; if (n + b.length > maxChars) break; out.push(b); used.push(s); n += b.length; }
  return { text: out.join("\n\n"), used };
}
