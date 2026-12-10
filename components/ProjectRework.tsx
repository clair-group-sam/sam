"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SamBusy from "@/components/SamBusy";
import { applyRework, proposeRework } from "@/app/(app)/proj/boards/rework-actions";
import type { Rework } from "@/lib/project-rework";

/* PRJ-04 (10/12, Guillaume) · on the page of a project: S.A.M. reworks the plan with the decisions answered and the assumptions
 * judged, shows what it would add, change and drop, and the owner ticks what is applied. Tasks started or finished are not touched. */
export default function ProjectRework({ id, entity, answered, judged }: { id: string; entity: string; answered: number; judged: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "ask" | "apply">(""); const [err, setErr] = useState(""); const [r, setR] = useState<Rework | null>(null); const [extra, setExtra] = useState(""); const [done, setDone] = useState("");
  const [add, setAdd] = useState<Set<string>>(new Set()); const [chg, setChg] = useState<Set<string>>(new Set()); const [drop, setDrop] = useState<Set<string>>(new Set()); const [sum, setSum] = useState(true);
  const flip = (set: React.Dispatch<React.SetStateAction<Set<string>>>, k: string) => set((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const can = answered + judged > 0 || extra.trim().length >= 6;
  async function ask() {
    setBusy("ask"); setErr(""); setDone("");
    const x = await proposeRework(id, extra).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "It took too long. Ask again." }));
    setBusy(""); if (!x.ok) { setErr(x.error); return; }
    setR(x.r); setAdd(new Set(x.r.add.map((t) => t.key))); setChg(new Set(x.r.change.map((c) => c.key))); setDrop(new Set(x.r.drop.map((d) => d.key))); setSum(true);
  }
  async function apply() {
    if (!r) return; setBusy("apply"); setErr("");
    const x = await applyRework({ id, plan: r.plan, add: [...add], change: [...chg], drop: [...drop], summary: sum, model: r.model }).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message : "Not applied." }));
    setBusy(""); if (!x.ok) { setErr(x.error); return; }
    setDone(`Applied: ${x.done.added} task${x.done.added === 1 ? "" : "s"} added, ${x.done.changed} changed, ${x.done.dropped} set to Not needed${sum ? ", summary updated" : ""}.`); setR(null); setExtra(""); router.refresh();
  }
  const nothing = r && !r.add.length && !r.change.length && !r.drop.length;
  const box = { borderTop: "1px solid var(--line)", padding: "12px 18px" } as const;
  return (
    <div style={box}>
      {!r && <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}>
        <span className="text-[13px]"><b>{answered}</b> decision{answered === 1 ? "" : "s"} answered, <b>{judged}</b> assumption{judged === 1 ? "" : "s"} confirmed or rejected.</span>
        <input className="inp" style={{ flex: 1, minWidth: 220 }} value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={2000} placeholder="Anything else that must change in the plan (optional)" disabled={!!busy} />
        <button type="button" className="btn primary" onClick={ask} disabled={!!busy || !can}>{busy === "ask" ? <><SamBusy entity={entity} />Reworking…</> : "Rework the plan with my answers"}</button>
      </div>}
      {!r && !busy && !done && <p className="mini mt-1">S.A.M. proposes the tasks to add, to change and those no longer needed; you tick what is applied. Tasks started or finished are never touched.</p>}
      {busy === "ask" && <div className="samwait mt-2" role="status"><SamBusy entity={entity} size={48} /><span><b>S.A.M. is reworking the plan.</b><span className="mini block">It reads the project as it stands and your answers. About a minute; keep this page open.</span></span></div>}
      {err && <p className="mini red mt-2" role="alert">{err}</p>}
      {done && <p className="mini mt-2" style={{ color: "var(--green-ink)" }} role="status">{done}</p>}
      {r && <div className="grid gap-3">
        <div className="flex items-center gap-3" style={{ flexWrap: "wrap" }}><b>What S.A.M. proposes</b><span className="mini">{r.add.length} to add, {r.change.length} to change, {r.drop.length} no longer needed. {r.locked} task{r.locked === 1 ? "" : "s"} already started, finished or tied to a file: left as they are.</span></div>
        {nothing && <p className="text-[13px]">Your answers change no task: the plan stands as it is. Only the summary below would be updated.</p>}
        {r.add.length > 0 && <div><div className="eyebrow mb-1">Tasks to add</div><ul className="grid gap-1">{r.add.map((t) => <li key={t.key}><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={add.has(t.key)} onChange={() => flip(setAdd, t.key)} style={{ marginTop: 3 }} /><span><b>{t.title}</b> <span className="mini mono">{t.owner_role ?? ""}{t.days ? `, ${t.days} d` : ""}</span><span className="mini block">{r.plan.phases.find((x) => x.key === t.phase)?.label ?? ""}{t.basis ? ` · ${t.basis}` : ""}{t.detail ? ` · ${t.detail}` : ""}</span></span></label></li>)}</ul></div>}
        {r.change.length > 0 && <div><div className="eyebrow mb-1">Tasks to change</div><ul className="grid gap-1">{r.change.map((c) => <li key={c.key}><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={chg.has(c.key)} onChange={() => flip(setChg, c.key)} style={{ marginTop: 3 }} /><span><b>{c.title}</b>{c.what.map((w, i) => <span key={i} className="mini block">{w.field}: <s>{w.before}</s> → <span style={{ color: "var(--navy)" }}>{w.after}</span></span>)}</span></label></li>)}</ul></div>}
        {r.drop.length > 0 && <div><div className="eyebrow mb-1">No longer needed (set to Not needed, not deleted)</div><ul className="grid gap-1">{r.drop.map((d) => <li key={d.key}><label className="flex gap-2 text-[13px]"><input type="checkbox" checked={drop.has(d.key)} onChange={() => flip(setDrop, d.key)} /><span>{d.title}</span></label></li>)}</ul></div>}
        <div><div className="eyebrow mb-1">Summary</div><label className="flex gap-2 text-[13px]" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={sum} onChange={() => setSum((v) => !v)} style={{ marginTop: 3 }} /><span>{r.plan.summary || "No new summary."}<span className="mini block">Your answers and verdicts stay in the record; {r.plan.questions.length} decision{r.plan.questions.length === 1 ? "" : "s"} and {r.plan.assumptions.length} assumption{r.plan.assumptions.length === 1 ? "" : "s"} stay open.</span></span></label></div>
        <div className="flex items-center gap-3"><button type="button" className="btn primary" onClick={apply} disabled={!!busy || (!add.size && !chg.size && !drop.size && !sum)}>{busy === "apply" ? "Applying…" : "Apply what is ticked"}</button><button type="button" className="btn" onClick={() => setR(null)} disabled={!!busy}>Discard</button><span className="mini">S.A.M. can be wrong: read each line before applying.</span></div>
      </div>}
    </div>
  );
}
