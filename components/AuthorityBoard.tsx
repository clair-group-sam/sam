"use client";
import { useEffect, useState } from "react";
import { saveAuthorityOrder } from "@/app/(app)/proj/boards/authority-actions";
import { actionResult } from "@/lib/build-guard";

/* 16/12/2026 (Guillaume) · the blocks of « Authorities – Forms & Exchanges »: in the order of the project, changed by dragging a
 * block by its handle (saved for the project); each block folds, and stays folded or open for this user on this browser. */
export type BoardBlock = { code: string; head: React.ReactNode; body: React.ReactNode };
export default function AuthorityBoard({ projectId, blocks, mayOrder }: { projectId: string; blocks: BoardBlock[]; mayOrder: boolean }) {
  const [order, setOrder] = useState(blocks.map((b) => b.code)); const [drag, setDrag] = useState<string | null>(null); const [err, setErr] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const key = `sam.auth.${projectId}`;
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(key) ?? "[]"); if (Array.isArray(v)) setClosed(new Set(v.map(String))); } catch { /* no storage */ } }, [key]);
  useEffect(() => { setOrder(blocks.map((b) => b.code)); }, [blocks]);
  const fold = (code: string, open: boolean) => setClosed((c) => { const n = new Set(c); if (open) n.delete(code); else n.add(code); try { localStorage.setItem(key, JSON.stringify([...n])); } catch { /* no storage */ } return n; });
  async function drop(on: string) {
    if (!drag || drag === on) return; const next = order.filter((x) => x !== drag); next.splice(next.indexOf(on), 0, drag); setOrder(next); setDrag(null);
    const r = actionResult(await saveAuthorityOrder(projectId, next).catch(() => undefined), "The order was not saved"); if (!r.ok) setErr(("error" in r && r.error) || "The order was not saved.");
  }
  const byCode = new Map(blocks.map((b) => [b.code, b]));
  return (
    <div className="grid gap-3">
      {err && <p className="mini red" role="alert">{err}</p>}
      {order.map((code) => { const b = byCode.get(code); if (!b) return null; return (
        <details key={code} id={`auth-${code}`} className={"card authblk" + (drag === code ? " dragging" : "")} open={!closed.has(code)} onToggle={(e) => fold(code, (e.currentTarget as HTMLDetailsElement).open)}
          onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); void drop(code); }}>
          <summary>{mayOrder && <span className="draghandle" draggable onDragStart={(e) => { setDrag(code); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} title="Drag to change the order of the authorities" aria-label="Drag to reorder">⠿</span>}{b.head}</summary>
          {!closed.has(code) && b.body}
        </details>); })}
    </div>
  );
}
