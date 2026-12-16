"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SamBusy from "@/components/SamBusy";
import { applyRework, dismissRework, proposeRework } from "@/app/(app)/proj/boards/rework-actions";
import type { Rework } from "@/lib/project-rework";
import { actionResult } from "@/lib/build-guard";

/* PRJ-04 (10/12, Guillaume) · on the page of a project: S.A.M. reworks the plan with the decisions answered and the assumptions
 * judged, shows what it would add, change and drop, and the owner ticks what is applied. Tasks started or finished are not touched. */
const asked = (x: { asked?: boolean }) => x.asked !== false;
const Why = ({ x }: { x: { because?: string } }) => (x.because ? <span className="mini block rwwhy">Why: {x.because}</span> : null);

export default function ProjectRework({ id, entity, answered, judged, auto, pending = 0 }: { id: string; entity: string; answered: number; judged: number; auto?: { instruction: string; label: string } | null; pending?: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "ask" | "apply">(""); const [err, setErr] = useState(""); const [r, setR] = useState<Rework | null>(null); const [extra, setExtra] = useState(""); const [done, setDone] = useState("");
  const [add, setAdd] = useState<Set<string>>(new Set()); const [chg, setChg] = useState<Set<string>>(new Set()); const [drop, setDrop] = useState<Set<string>>(new Set()); const [sum, setSum] = useState(true);
  const flip = (set: React.Dispatch<React.SetStateAction<Set<string>>>, k: string) => set((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const can = answered + judged > 0 || extra.trim().length >= 6;
  // 12/12 · an "Ask" task closed with its answer: S.A.M. proposes at once what the answer changes, for the owner to validate
  const started = useRef(false);
  useEffect(() => { if (auto && !started.current) { started.current = true; void ask(auto.instruction); document.getElementById("rework")?.scrollIntoView({ behavior: "smooth", block: "start" }); } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  async function ask(given?: string) {
    setBusy("ask"); setErr(""); setDone("");
    const x = actionResult(await proposeRework(id, given ?? extra).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "It took too long. Ask again." })), "No proposal");
    setBusy(""); if (!x.ok) { setErr(x.error); return; }
    if (given !== undefined && typeof window !== "undefined") window.history.replaceState(null, "", window.location.pathname); // a reload does not ask again
    // 14/12 · only what follows from the owner's instruction and answers is ticked; the suggestions of S.A.M. are shown apart, not ticked
    setR(x.r); setAdd(new Set(x.r.add.filter(asked).map((t) => t.key))); setChg(new Set(x.r.change.filter(asked).map((c) => c.key))); setDrop(new Set(x.r.drop.filter(asked).map((d) => d.key))); setSum(true);
  }
  async function apply() {
    if (!r) return; setBusy("apply"); setErr(""); setDone("");
    // 14/12 · never silent: a failure (an action of an old build included) is said, the proposal stays to apply again
    const x = actionResult(await applyRework({ id, plan: r.plan, add: [...add], change: [...chg], drop: [...drop], summary: sum, model: r.model, settled: sum ? r.settled : [], judged: sum ? r.judged : [], closedRisks: sum ? r.closedRisks : [] }).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "Not applied." })), "Not applied");
    setBusy(""); if (!x.ok) { setErr(`Nothing was applied. ${x.error}`); return; }
    setDone(`Applied: ${x.done.added} task${x.done.added === 1 ? "" : "s"} added, ${x.done.changed} changed, ${x.done.dropped} set to Not needed${sum ? ", summary updated" : ""}.`); setR(null); setExtra(""); router.refresh();
  }
  const nothing = r && !r.add.length && !r.change.length && !r.drop.length;
  const box = { borderTop: "1px solid var(--line)", padding: "12px 18px" } as const;
  return (
    <div style={pending > 0 && !r ? { ...box, background: "var(--amber-s)", borderTop: "2px solid var(--amber-line)" } : box} id="rework">
      {!r && <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}>
        {pending > 0 ? <span className="text-[13px] rwpend"><b>{pending} new answer{pending > 1 ? "s" : ""}</b> since the last rework: rework the plan to take {pending > 1 ? "them" : "it"} into account.</span>
          : <span className="text-[13px]"><span className="pill green">Up to date</span> the plan takes all your answers into account ({answered} decision{answered === 1 ? "" : "s"}, {judged} assumption{judged === 1 ? "" : "s"}).</span>}
        <input className="inp" style={{ flex: 1, minWidth: 220 }} value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={2000} placeholder="Anything else that must change in the plan (optional)" disabled={!!busy} />
        <button type="button" className="btn primary" onClick={() => ask()} disabled={!!busy || !can}>{busy === "ask" ? <><SamBusy entity={entity} />Reworking…</> : "Rework the plan with my answers"}</button>
      </div>}
      {!r && !busy && !done && <p className="mini mt-1">S.A.M. proposes the tasks to add, to change and those no longer needed; you tick what is applied. Tasks started or finished are never touched.</p>}
      {busy === "ask" && <div className="samwait mt-2" role="status"><SamBusy entity={entity} size={48} /><span><b>S.A.M. is reworking the plan.</b><span className="mini block">It reads the project as it stands and your answers. About a minute; keep this page open.</span></span></div>}
      {err && <p className="mini red mt-2" role="alert">{err}</p>}
      {done && <p className="mini mt-2" style={{ color: "var(--green-ink)" }} role="status">{done}</p>}
      {r && <div className="grid gap-3">
        {auto && <p className="text-[13px]" style={{ margin: 0 }}>Because of your answer to <b>{auto.label}</b>. Only what this answer calls for is proposed.</p>}
        <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}><b>What S.A.M. proposes</b><span className="mini">{r.add.length} to add, {r.change.length} to change, {r.drop.length} no longer needed{(() => { const n = [...r.add, ...r.change, ...r.drop].filter((x) => !asked(x)).length; return n ? ` (${n} not asked, shown apart)` : ""; })()}. {r.locked} task{r.locked === 1 ? "" : "s"} already started, finished or tied to a file: left as they are.</span></div>
        {nothing && <p className="text-[13px]">Your answers change no task: the plan stands as it is. Only the summary below would be updated.</p>}
        {(["asked", "not"] as const).map((g) => { const A = r.add.filter((t) => asked(t) === (g === "asked")), C = r.change.filter((c) => asked(c) === (g === "asked")), D = r.drop.filter((d) => asked(d) === (g === "asked"));
          if (!A.length && !C.length && !D.length) return null;
          return <div key={g} className={g === "not" ? "rwnot" : "grid gap-3"} style={g === "not" ? { border: "1px dashed var(--line)", borderRadius: 6, padding: "8px 12px" } : undefined}>
            {g === "not" && <div className="mb-1"><b className="text-[13px]">Not asked: suggestions of S.A.M.</b><span className="mini block">They do not follow from your instruction or answers. Not ticked: tick one only if you want it.</span></div>}
            {A.length > 0 && <div><div className="eyebrow mb-1">Tasks to add</div><ul className="grid gap-1">{A.map((t) => <li key={t.key}><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={add.has(t.key)} onChange={() => flip(setAdd, t.key)} style={{ marginTop: 3 }} /><span><b>{t.title}</b> <span className="mini mono">{t.owner_role ?? ""}{t.days ? `, ${t.days} d` : ""}</span><span className="mini block">{r.plan.phases.find((x) => x.key === t.phase)?.label ?? ""}{t.basis ? ` · ${t.basis}` : ""}{t.detail ? ` · ${t.detail}` : ""}</span><Why x={t} /></span></label></li>)}</ul></div>}
            {C.length > 0 && <div><div className="eyebrow mb-1">Tasks to change</div><ul className="grid gap-1">{C.map((c) => <li key={c.key}><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={chg.has(c.key)} onChange={() => flip(setChg, c.key)} style={{ marginTop: 3 }} /><span><b>{c.title}</b>{c.what.map((w, i) => <span key={i} className="mini block">{w.field}: {w.before && w.after ? <><s>{w.before}</s> → </> : null}{w.after ? <span style={{ color: "var(--navy)" }}>{w.after}</span> : <s>{w.before}</s>}</span>)}<Why x={c} /></span></label></li>)}</ul></div>}
            {D.length > 0 && <div><div className="eyebrow mb-1">No longer needed (set to Not needed, not deleted)</div><ul className="grid gap-1">{D.map((d) => <li key={d.key}><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={drop.has(d.key)} onChange={() => flip(setDrop, d.key)} style={{ marginTop: 3 }} /><span>{d.title}<Why x={d} /></span></label></li>)}</ul></div>}
          </div>; })}

        {(r.settled.length > 0 || r.judged.length > 0 || r.closedRisks.length > 0) && <div><div className="eyebrow mb-1">Decisions, assumptions and risks this settles</div><ul className="grid gap-1 text-[13px]">
          {r.closedRisks.map((x, i) => <li key={`r${i}`}><s>{x.risk}</s> <span className="pill green">risk closed</span>{x.because && <span className="mini block">{x.because}</span>}</li>)}
          {r.settled.map((x, i) => <li key={`s${i}`}>{x.question} <b>→ {x.answer}</b></li>)}
          {r.judged.map((x, i) => <li key={`j${i}`}>{x.assumption} <span className={"pill " + (x.verdict === "confirmed" ? "green" : x.verdict === "rejected" ? "red" : "")}>{x.verdict}{x.text ? `: ${x.text}` : ""}</span></li>)}
        </ul><span className="mini">Kept in the record with their source when the summary below is applied.</span></div>}
        <div><div className="eyebrow mb-1">Summary</div><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={sum} onChange={() => setSum((v) => !v)} style={{ marginTop: 3 }} /><span>{r.plan.summary || "No new summary."}<span className="mini block">Your answers and verdicts stay in the record; {r.plan.questions.length} decision{r.plan.questions.length === 1 ? "" : "s"} and {r.plan.assumptions.length} assumption{r.plan.assumptions.length === 1 ? "" : "s"} stay open.</span></span></label></div>
        <div className="flex items-center gap-3"><button type="button" className="btn primary" onClick={apply} disabled={!!busy || (!add.size && !chg.size && !drop.size && !sum)}>{busy === "apply" ? "Applying…" : "Apply what is ticked"}</button><button type="button" className="btn" onClick={async () => { setR(null); await dismissRework(id).catch(() => null); router.refresh(); }} disabled={!!busy}>Discard</button><span className="mini">S.A.M. can be wrong: read each line before applying.</span></div>
      </div>}
    </div>
  );
}
