"use client";
import { useEffect, useRef, useState } from "react";
import { answerForPortal } from "@/app/(app)/proj/auth/sync/actions";

/* 08/12 · « ↑ Prepare on METEOR / TMCAD »: S.A.M. hands our answer (root cause, corrective actions) to the S.A.M. Reader, which opens the
 * finding on the portal in the person's own session and fills the portal's forms step by step. It never clicks Save / Reply / Send:
 * the person checks and saves on the portal. Not signed in → the portal tab stays open in front and S.A.M. says so. */
export default function PortalPrepareButton({ findings, label }: { findings: { id: string; number: string; ref: string | null; title: string }[]; label: string }) {
  const [pick, setPick] = useState(findings[0]?.id ?? ""); const [busy, setBusy] = useState<string | null>(null); const [note, setNote] = useState<string | null>(null);
  const reqId = useRef(""); const [ext, setExt] = useState<string | null | undefined>(undefined);
  useEffect(() => { const t = setTimeout(() => setExt(document.documentElement.dataset.samReader ?? null), 400); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const on = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== location.origin) return; const m = ev.data as { type?: string; id?: string; progress?: string; done?: boolean; result?: { signIn?: boolean; error?: string; steps?: number; already?: number } };
      if (m?.type !== "SAM_PREPARE" || m.id !== reqId.current) return;
      if (m.progress) setBusy(m.progress);
      if (m.done) { reqId.current = ""; setBusy(null); const r = m.result ?? {};
        setNote(r.signIn ? `${label}: not signed in. The portal is open in a Chrome tab: enter your credentials there, then click again.` : r.error ? `${label}: ${r.error}` : `${label} is open on the finding with a S.A.M. panel: ${r.steps ?? 0} step${r.steps === 1 ? "" : "s"} to fill${r.already ? `, ${r.already} action${r.already === 1 ? "" : "s"} already on the portal` : ""}. Each step fills the portal's form; check it and click the portal's own Save button. Nothing is sent by S.A.M.`); }
    };
    window.addEventListener("message", on); return () => window.removeEventListener("message", on);
  }, [label]);
  const go = async () => {
    setNote(null); setBusy("Reading our answer in S.A.M.…");
    const a = await answerForPortal(pick); if (!a.ok) { setBusy(null); setNote(a.error ?? "Not ready"); return; }
    reqId.current = Math.random().toString(36).slice(2); setBusy("Asking the S.A.M. Reader…");
    window.postMessage({ type: "SAM_PREPARE_PORTAL", id: reqId.current, payload: a }, location.origin);
  };
  if (ext === undefined) return null;
  if (!ext) return <span className="mini">↑ needs the S.A.M. Reader extension</span>;
  if (!findings.length) return <button type="button" className="btn" disabled title="No open authority finding with a portal reference">↑ Prepare on {label}</button>;
  return <span className="flex gap-1 items-center" style={{ flexWrap: "wrap" }}>
    <select className="inp" style={{ marginTop: 0, maxWidth: 260 }} value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Finding to prepare">{findings.map((f) => <option key={f.id} value={f.id}>{f.ref ?? f.number} · {f.title.slice(0, 50)}</option>)}</select>
    <button type="button" className="btn" onClick={go} disabled={!!busy}>{busy ?? `↑ Prepare on ${label}`}</button>
    {note && <span className="mini" style={{ flexBasis: "100%" }}>{note}</span>}
  </span>;
}
