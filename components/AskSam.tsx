"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import SamBusy from "@/components/SamBusy";
import { askSam } from "@/app/(app)/proj/boards/ask-actions";
import { VERDICT_LABEL, type Analysis } from "@/lib/project-ask";
import { actionResult } from "@/lib/build-guard";

/* PRJ-07 (17/12, Guillaume, 9HMAF) · « Ask S.A.M. » beside the answer of a decision or of a question task. S.A.M. reads the rules
 * and the manuals it holds and says what they settle, what stays to check, or that it is an internal decision. The person
 * decides: « Use this answer » only fills the answer field, which is then corrected and saved as usual. */
const TONE = { rules: "green", depends: "amber", internal: "", no_text: "" } as const;
const day = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export default function AskSam({ id, entity, question, taskId = null, initial = null, mayAsk, scope = "li", folded = false }: { id: string; entity: string; question: string; taskId?: string | null; initial?: Analysis | null; mayAsk: boolean; scope?: "li" | "form"; folded?: boolean }) {
  const [a, setA] = useState<Analysis | null>(initial); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  const root = useRef<HTMLDivElement>(null);
  async function ask() {
    setBusy(true); setErr(""); setNote("");
    const x = actionResult(await askSam({ id, question, taskId }).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "It took too long. Ask again." })), "No analysis");
    setBusy(false); if (!x.ok) { setErr(x.error); return; }
    setA(x.a); if (!x.saved) setNote("This analysis could not be kept in the project: it is shown now only.");
  }
  function use() {
    const field = root.current?.closest(scope)?.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name="answer"]'); if (!field || !a) return;
    field.value = a.answer.slice(0, field.maxLength > 0 ? field.maxLength : 300); field.focus(); setNote("Put in the answer field: correct it if needed, then save it.");
  }
  if (!a && !mayAsk) return null;
  const body = a && <div className="askres">
    <div className="askhead"><span className={"pill " + TONE[a.verdict]}>{VERDICT_LABEL[a.verdict]}</span><span className="mini">S.A.M. analysis of {day(a.created_at)}, from {a.searched.rules} rule text{a.searched.rules === 1 ? "" : "s"}, {a.searched.manuals} manual passage{a.searched.manuals === 1 ? "" : "s"} and {a.searched.practice ?? 0} of our own files. You decide.</span></div>
    {a.answer && <p className="askans">{a.answer}</p>}
    {a.reasoning && <p className="askwhy">{a.reasoning}</p>}
    {a.missing && <p className="askwhy"><b>{a.verdict === "depends" ? "To check: " : a.verdict === "no_text" ? "Missing: " : "Still applies: "}</b>{a.missing}</p>}
    {(a.searched.codes.length > 0 || (a.searched.words ?? []).length > 0) && <p className="mini">Looked for{a.searched.codes.length ? `: ${a.searched.codes.join(", ")}` : ""}{(a.searched.words ?? []).length ? `${a.searched.codes.length ? ";" : ":"} in the manuals: ${(a.searched.words ?? []).join(", ")}` : ""}.</p>}
    {a.cites.length > 0 && <ul className="askcites">{a.cites.map((c, i) => <li key={i}>{c.href ? <Link href={c.href} target="_blank"><b>{c.ref}</b></Link> : <b>{c.ref}</b>}{c.title ? ` ${c.title}` : ""}{c.version ? <span className="mini"> · {c.version}</span> : null}{c.quote ? <span className="askq">“{c.quote}”</span> : null}</li>)}</ul>}
    {mayAsk && <div className="flex items-center gap-2" style={{ flexWrap: "wrap" }}>
      {a.answer && <button type="button" className="btn sm" onClick={use}>Use this answer</button>}
      <button type="button" className="btn sm" onClick={ask} disabled={busy}>{busy ? "Asking…" : "Ask again"}</button>
    </div>}
  </div>;
  return <div className="asksam" ref={root}>
    {!a && <button type="button" className="btn sm" onClick={ask} disabled={busy} title="S.A.M. reads the rules and the manuals it holds; it says so when no text settles the question">{busy ? "Asking…" : "Ask S.A.M."}</button>}
    {busy && <div className="samwait mt-1" role="status"><SamBusy entity={entity} size={36} /><span><b>S.A.M. is reading the texts.</b><span className="mini block">The rules loaded and the published manuals. Under a minute; keep this page open.</span></span></div>}
    {err && <p className="mini red mt-1" role="alert">{err}</p>}
    {a && (folded ? <details className="askfold"><summary className="mini">S.A.M. analysis: {VERDICT_LABEL[a.verdict].toLowerCase()}</summary>{body}</details> : body)}
    {note && <p className="mini mt-1" role="status">{note}</p>}
  </div>;
}
