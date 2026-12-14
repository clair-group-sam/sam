"use client";
import { useEffect, useState } from "react";
import { STALE_MSG, isStale, markStale } from "@/lib/build-guard";

/* 14/12 · see lib/build-guard.ts. Checks the build every minute and when the tab comes back; once S.A.M. was deployed again,
 * a form sent from this page is stopped with a banner (reload), and an action that fails without a word is reported. */
export default function ActionGuard({ build }: { build: string }) {
  const [stale, setStale] = useState(false); const [lost, setLost] = useState("");
  useEffect(() => {
    let off = false;
    const check = async () => {
      try { const r = await fetch("/api/health", { cache: "no-store" }); const j = (await r.json()) as { build?: string };
        if (!off && j.build && build && j.build !== build) { markStale(); setStale(true); } } catch { /* offline: the next check */ }
    };
    const t = setInterval(check, 60_000); const vis = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", vis); window.addEventListener("focus", vis);
    const submit = (e: SubmitEvent) => { if (!isStale() || (e.target as HTMLFormElement | null)?.getAttribute("method")?.toLowerCase() === "get") return; e.preventDefault(); e.stopImmediatePropagation(); setStale(true); };
    const rej = (e: PromiseRejectionEvent) => { const m = String((e.reason as Error)?.message ?? e.reason ?? ""); if (/server action|failed to fetch|unexpected response/i.test(m)) setLost(isStale() ? STALE_MSG : "The last change could not be sent to S.A.M. (connection or update): reload the page and check it."); };
    document.addEventListener("submit", submit, true); window.addEventListener("unhandledrejection", rej);
    return () => { off = true; clearInterval(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("focus", vis); document.removeEventListener("submit", submit, true); window.removeEventListener("unhandledrejection", rej); };
  }, [build]);
  if (!stale && !lost) return null;
  return (
    <div role="alert" className="actguard" style={{ position: "fixed", left: "50%", bottom: 18, transform: "translateX(-50%)", zIndex: 80, background: "var(--amber-s)", border: "1px solid var(--amber-line)", borderRadius: 8, padding: "10px 14px", boxShadow: "0 4px 18px rgba(0,0,0,.15)", display: "flex", gap: 12, alignItems: "center", maxWidth: "min(680px, calc(100vw - 32px))" }}>
      <span className="text-[13px]">{lost || STALE_MSG}</span>
      <button type="button" className="btn primary" onClick={() => window.location.reload()}>Reload</button>
    </div>
  );
}
